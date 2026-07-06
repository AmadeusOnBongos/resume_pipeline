#!/usr/bin/env node

import http from 'http';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { readFile, writeFile, mkdir } from 'fs/promises';
import { exec } from 'child_process';
import crypto from 'crypto';
import { chromium } from 'playwright';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const PORT = parseInt(process.env.PORT || '9876', 10);

const JOBS = new Map();
const QUEUE = [];
let PROCESSING = false;
let BROWSER = null;

class Job {
  constructor(url) {
    this.id = crypto.randomUUID().slice(0, 8);
    this.url = url;
    this.company = '';
    this.role = '';
    this.status = 'queued';
    this.step = 0;
    this.stepName = 'Queued';
    this.totalSteps = 7;
    this.steps = [
      'Fetching job description',        // 0
      'Extracting company & role',        // 1
      'Running pipeline phase 1',         // 2
      'Generating tailored resume',       // 3
      'Rendering resume PDF',             // 4
      'Generating cover letter',          // 5
      'Rendering final PDFs',             // 6
    ];
    this.log = [];
    this.error = null;
    this.pdfs = [];
    this.createdAt = Date.now();
  }
  setStep(n) {
    this.step = n;
    this.stepName = this.steps[n] || 'Unknown';
  }
  addLog(msg) {
    const ts = new Date().toLocaleTimeString();
    this.log.push(`[${ts}] ${msg}`);
  }
}

function execCmd(cmd) {
  return new Promise((resolve_, reject) => {
    exec(cmd, { cwd: ROOT, maxBuffer: 5 * 1024 * 1024, timeout: 120000 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr.slice(0, 2000) || stdout.slice(0, 2000) || err.message));
      } else {
        resolve_({ stdout: stdout.trim(), stderr: stderr.trim() });
      }
    });
  });
}

async function getBrowser() {
  if (BROWSER && BROWSER.isConnected()) return BROWSER;
  BROWSER = await chromium.launch({ headless: true });
  return BROWSER;
}

async function closeBrowser() {
  if (BROWSER) {
    try { await BROWSER.close(); } catch {}
    BROWSER = null;
  }
}

function parseOCJson(stdout) {
  const cleaned = stdout.replace(/\u001b\[.*?m/g, '').trim();
  const fences = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/);
  const jsonStr = fences ? fences[1].trim() : cleaned;
  const match = jsonStr.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`Could not find JSON in opencode output:\n${cleaned.slice(0, 500)}`);
  return JSON.parse(match[0]);
}

async function fetchJD(job) {
  job.addLog(`Fetching: ${job.url}`);
  const jdPath = resolve(ROOT, 'build', 'jd.txt');
  await mkdir(resolve(ROOT, 'build'), { recursive: true });

  const prompt = [
    `Visit ${job.url} using WebFetch. Extract the job description and save it to build/jd.txt.`,
    `Output only the word 'ok'.`,
  ].join(' ');

  try {
    await execCmd(`opencode run --auto ${JSON.stringify(prompt)}`);
    const content = await readFile(jdPath, 'utf-8').catch(() => '');
    if (content.trim().length > 100) {
      job.addLog(`Fetched ${content.length} chars via opencode`);
      return;
    }
    job.addLog('opencode fetch produced short content, falling back to Playwright...');
  } catch (e) {
    job.addLog(`opencode fetch unavailable, falling back to Playwright...`);
  }

  const b = await getBrowser();
  const page = await b.newPage();
  try {
    await page.goto(job.url, { waitUntil: 'networkidle', timeout: 45000 });
    await page.waitForTimeout(1500);
    const text = await page.evaluate(() => document.body.innerText);
    await writeFile(jdPath, text);
    job.addLog(`Fetched ${text.length} chars via Playwright`);
  } catch (err) {
    job.addLog(`Fetch error: ${err.message}`);
    throw err;
  } finally {
    await page.close();
  }
}

async function extractMeta(job) {
  const jdPath = resolve(ROOT, 'build', 'jd.txt');
  const jdText = await readFile(jdPath, 'utf-8');
  const truncated = jdText.slice(0, 8000);

  const prompt = [
    `Extract the target company name and job title from this job description text.`,
    `Output ONLY valid JSON with nothing else: {"company":"Company Name","role":"Job Title"}`,
    ``,
    `TEXT:`,
    truncated,
  ].join('\n');

  job.addLog('Extracting company and role via opencode...');
  const { stdout } = await execCmd(`opencode run --auto ${JSON.stringify(prompt)}`);

  const meta = parseOCJson(stdout);
  job.company = meta.company || '';
  job.role = meta.role || '';
  job.addLog(`Company: ${job.company}, Role: ${job.role}`);

  if (!job.company || !job.role) {
    throw new Error(`Could not extract company/role. Got: company="${job.company}", role="${job.role}"`);
  }
}

async function phase1(job) {
  const company = JSON.stringify(job.company);
  const role = JSON.stringify(job.role);
  job.addLog('Running: node scripts/run.mjs...');
  await execCmd(`node scripts/run.mjs --company ${company} --role ${role}`);
  job.addLog('Task files created in build/');
}

async function generateResume(job) {
  const prompt = [
    `Read build/agent-task.md and generate build/resume.json according to the instructions.`,
    `Output only valid JSON, no markdown fences, no commentary.`,
  ].join(' ');

  job.addLog('Generating resume via opencode...');
  const { stdout } = await execCmd(`opencode run --auto ${JSON.stringify(prompt)}`);

  const resumePath = resolve(ROOT, 'build', 'resume.json');
  let content;
  try {
    content = await readFile(resumePath, 'utf-8');
  } catch {
    const parsed = parseOCJson(stdout);
    await writeFile(resumePath, JSON.stringify(parsed, null, 2));
    content = JSON.stringify(parsed);
  }

  JSON.parse(content);
  job.addLog(`resume.json generated and valid`);
}

async function renderResume(job) {
  job.addLog('Rendering resume...');
  const { stdout } = await execCmd(`node scripts/run.mjs --continue --cover-letter`);
  job.addLog('Resume PDF generated');

  try {
    const result = JSON.parse(stdout);
    if (result.pdf) job.pdfs.push(result.pdf);
  } catch {}
}

async function generateCoverLetter(job) {
  const taskPath = resolve(ROOT, 'build', 'cover-letter-task.md');
  let taskContent;
  try {
    taskContent = await readFile(taskPath, 'utf-8');
  } catch {
    job.addLog('No cover letter task found, skipping');
    return;
  }

  const coverLine = taskContent.match(/`(build\/cover-letter-\S+\.txt)`/);
  if (!coverLine) {
    job.addLog('No cover letter output path in task, skipping');
    return;
  }
  const coverPath = coverLine[1];

  const prompt = [
    `Read build/cover-letter-task.md and generate the cover letter text file at ${coverPath} as specified in the task.`,
    `Output only the cover letter text, no markdown fences, no commentary.`,
  ].join(' ');

  job.addLog('Generating cover letter via opencode...');
  const { stdout } = await execCmd(`opencode run --auto ${JSON.stringify(prompt)}`);

  const fullPath = resolve(ROOT, coverPath);
  let content;
  try {
    content = await readFile(fullPath, 'utf-8');
  } catch {
    content = stdout;
    await writeFile(fullPath, stdout);
  }
  job.addLog(`Cover letter generated (${content.split(/\s+/).filter(Boolean).length} words)`);
}

async function renderCoverLetter(job) {
  job.addLog('Rendering final PDFs...');
  const { stdout } = await execCmd(`node scripts/run.mjs --continue --cover-letter`);

  try {
    const result = JSON.parse(stdout);
    if (result.pdf && !job.pdfs.includes(result.pdf)) job.pdfs.push(result.pdf);
    if (result.coverLetter?.pdf) job.pdfs.push(result.coverLetter.pdf);
  } catch {}

  job.addLog('Done!');
}

async function runJob(job) {
  try {
    job.status = 'running';

    job.setStep(0);
    await fetchJD(job);

    job.setStep(1);
    await extractMeta(job);

    job.setStep(2);
    await phase1(job);

    job.setStep(3);
    await generateResume(job);

    job.setStep(4);
    await renderResume(job);

    job.setStep(5);
    await generateCoverLetter(job);

    job.setStep(6);
    await renderCoverLetter(job);

    job.status = 'done';
    job.step = job.totalSteps;
    job.stepName = 'Complete';
  } catch (err) {
    job.status = 'error';
    job.error = err.message;
    job.addLog(`ERROR: ${err.message}`);
  }
}

async function processQueue() {
  if (PROCESSING) return;
  PROCESSING = true;

  while (QUEUE.length > 0) {
    const id = QUEUE.shift();
    const job = JOBS.get(id);
    if (!job || job.status === 'done' || job.status === 'error') continue;
    await runJob(job);
  }

  PROCESSING = false;
}

function urlDecodeQuery(q) {
  const params = new URLSearchParams(q);
  return Object.fromEntries(params.entries());
}

function serveFile(res, filePath, contentType) {
  readFile(filePath)
    .then((data) => {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(data);
    })
    .catch(() => {
      res.writeHead(404);
      res.end('Not found');
    });
}

async function handleRequest(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;
  const method = req.method;

  res.setHeader('Access-Control-Allow-Origin', '*');

  if (pathname === '/status' || pathname === '/api/status') {
    const data = {
      queue: QUEUE,
      jobs: Array.from(JOBS.values()).map((j) => ({
        id: j.id,
        url: j.url,
        company: j.company,
        role: j.role,
        status: j.status,
        step: j.step,
        totalSteps: j.totalSteps,
        stepName: j.stepName,
        steps: j.steps,
        error: j.error,
        pdfs: j.pdfs,
        log: j.log,
        createdAt: j.createdAt,
      })),
    };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
    return;
  }

  if (pathname === '/apply') {
    const params = urlDecodeQuery(url.search.slice(1));
    const targetUrl = params.url;
    if (!targetUrl) {
      res.writeHead(400);
      res.end('Missing url parameter');
      return;
    }
    const job = new Job(targetUrl);
    JOBS.set(job.id, job);
    QUEUE.push(job.id);
    processQueue();

    res.writeHead(302, { Location: '/' });
    res.end();
    return;
  }

  if (pathname === '/' || pathname === '/dashboard') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(dashboardHTML());
    return;
  }

  if (pathname.startsWith('/output/')) {
    const requested = resolve(ROOT, pathname.slice(1));
    if (!requested.startsWith(resolve(ROOT, 'output'))) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    serveFile(res, requested, 'application/pdf');
    return;
  }

  if (pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }

  res.writeHead(404);
  res.end('Not found');
}

function dashboardHTML() {
  const protocol = 'http';
  const host = `localhost:${PORT}`;
  const bookmarklet = `javascript:window.open('${protocol}://${host}/apply?url='+encodeURIComponent(location.href),'_blank')`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Resume Pipeline</title>
<style>
  :root {
    --bg: #0f1117;
    --surface: #1a1d27;
    --surface2: #242838;
    --border: #2e3348;
    --text: #e1e4ee;
    --text-dim: #8b90a5;
    --accent: #0a8f86;
    --accent-glow: #0a8f8644;
    --green: #34d399;
    --yellow: #fbbf24;
    --red: #f87171;
    --blue: #60a5fa;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
    background: var(--bg);
    color: var(--text);
    padding: 24px;
  }
  .container { max-width: 960px; margin: 0 auto; }
  h1 { font-size: 22px; font-weight: 600; margin-bottom: 6px; color: var(--accent); }
  .subtitle { color: var(--text-dim); font-size: 13px; margin-bottom: 20px; }

  .bookmarklet-box {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 16px 20px;
    margin-bottom: 24px;
  }
  .bookmarklet-box p { font-size: 13px; color: var(--text-dim); margin-bottom: 8px; }
  .bm-link {
    display: inline-block;
    background: var(--accent);
    color: #fff;
    padding: 8px 18px;
    border-radius: 6px;
    font-size: 14px;
    font-weight: 500;
    text-decoration: none;
    cursor: grab;
    user-select: none;
  }
  .bm-link:hover { filter: brightness(1.15); }
  .bm-hint { font-size: 12px; color: var(--text-dim); margin-top: 6px; }

  .section-title { font-size: 15px; font-weight: 600; margin-bottom: 12px; }

  #queue { width: 100%; border-collapse: collapse; }
  #queue th {
    text-align: left;
    font-size: 11px;
    font-weight: 500;
    color: var(--text-dim);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
  }
  #queue td {
    padding: 10px;
    font-size: 13px;
    border-bottom: 1px solid var(--border);
    vertical-align: middle;
  }
  #queue tr:hover td { background: var(--surface2); }
  #queue tr.running td { background: var(--surface); }
  #queue tr.running { border-left: 3px solid var(--accent); }

  .status-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    font-weight: 500;
    padding: 3px 10px;
    border-radius: 20px;
  }
  .status-queued { background: var(--surface2); color: var(--text-dim); }
  .status-running { background: var(--accent-glow); color: var(--accent); }
  .status-done { background: #34d39922; color: var(--green); }
  .status-error { background: #f8717122; color: var(--red); }

  .step-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 4px;
  }
  .step-dot {
    width: 8px; height: 8px; border-radius: 50%;
    background: var(--border);
    flex-shrink: 0;
  }
  .step-dot.active { background: var(--accent); box-shadow: 0 0 6px var(--accent-glow); }
  .step-dot.done { background: var(--green); }

  .step-label { font-size: 11px; color: var(--text-dim); margin-left: 2px; }

  .pdf-link {
    color: var(--blue);
    text-decoration: none;
    font-size: 12px;
  }
  .pdf-link:hover { text-decoration: underline; }

  .error-msg { color: var(--red); font-size: 12px; margin-top: 2px; }

  .log-panel {
    background: #00000033;
    border-radius: 6px;
    padding: 8px 12px;
    margin-top: 4px;
    font-family: 'SF Mono', 'Cascadia Code', monospace;
    font-size: 11px;
    color: var(--text-dim);
    max-height: 120px;
    overflow-y: auto;
  }
  .log-panel div + div { margin-top: 2px; }

  .empty-state {
    text-align: center;
    padding: 48px 20px;
    color: var(--text-dim);
  }
  .empty-state .big { font-size: 36px; margin-bottom: 8px; }
  .empty-state p { font-size: 14px; }

  @media (max-width: 700px) {
    #queue th:nth-child(1),
    #queue td:nth-child(1) { display: none; }
    body { padding: 12px; }
  }
</style>
</head>
<body>
<div class="container">
  <h1>&#x1F4C4; Resume Pipeline</h1>
  <p class="subtitle">Queue jobs from any job board &mdash; PDFs land in <code>output/</code></p>

  <div class="bookmarklet-box">
    <p>Drag this to your bookmarks bar, then click it on any job page:</p>
    <a class="bm-link" href="${bookmarklet}">&#x1F4CB; Apply This Job</a>
    <div class="bm-hint">Opens a new tab and queues the job. Return here to track progress.</div>
  </div>

  <div class="section-title">&#x1F9F9; Job Queue</div>

  <div id="app">
    <div class="empty-state" id="empty">
      <div class="big">&#x1F4ED;</div>
      <p>No jobs queued yet. Click the bookmarklet on a job posting to start.</p>
    </div>
    <table id="queue" style="display:none">
      <thead>
        <tr>
          <th>#</th>
          <th>Company</th>
          <th>Role</th>
          <th>Status</th>
          <th>Progress</th>
          <th>PDF</th>
        </tr>
      </thead>
      <tbody id="tbody"></tbody>
    </table>
  </div>
</div>

<script>
const POLL_MS = 1200;
const tbody = document.getElementById('tbody');
const table = document.getElementById('queue');
const empty = document.getElementById('empty');

async function poll() {
  try {
    const res = await fetch('/status');
    const data = await res.json();
    render(data);
  } catch {}
  setTimeout(poll, POLL_MS);
}

function render(data) {
  const jobs = data.jobs || [];
  if (jobs.length === 0) {
    table.style.display = 'none';
    empty.style.display = 'block';
    return;
  }
  table.style.display = '';
  empty.style.display = 'none';

  tbody.innerHTML = jobs.map((j, i) => {
    const statusClass = 'status-' + j.status;
    const statusIcon = j.status === 'queued' ? '&#x23F3;' :
      j.status === 'running' ? '&#x25B6;' :
      j.status === 'done' ? '&#x2705;' : '&#x274C;';
    const isRunning = j.status === 'running';
    const rowClass = isRunning ? 'running' : '';

    let stepHtml = '';
    if (j.status === 'queued') {
      stepHtml = '<span style="color:var(--text-dim);font-size:12px">Waiting...</span>';
    } else if (j.status === 'running') {
      const dots = j.steps.map((s, si) => {
        const cls = si < j.step ? 'done' : si === j.step ? 'active' : '';
        return '<span class="step-dot ' + cls + '"></span>';
      }).join('');
      stepHtml = '<div class="step-bar">' + dots + '<span class="step-label">' + j.stepName + '</span></div>';
    } else if (j.status === 'done') {
      stepHtml = '<span style="color:var(--green);font-size:12px">&#x2705; Complete</span>';
    } else {
      stepHtml = '<span style="color:var(--red);font-size:12px">' + (j.error || 'Failed') + '</span>';
    }

    const pdfLinks = j.pdfs && j.pdfs.length
      ? j.pdfs.map(p => {
          const f = p.split('/').pop();
          const rel = '/output/' + f;
          return '<a class="pdf-link" href="' + rel + '" target="_blank">&#x1F4C4; ' + f + '</a>';
        }).join('<br>')
      : '<span style="color:var(--text-dim);font-size:12px">--</span>';

    const logHtml = j.log && j.log.length
      ? '<div class="log-panel">' + j.log.map(l => '<div>' + l.replace(/</g,'&lt;') + '</div>').join('') + '</div>'
      : '';

    return '<tr class="' + rowClass + '">' +
      '<td style="color:var(--text-dim);font-size:12px">' + (i + 1) + '</td>' +
      '<td><strong>' + esc(j.company || '?') + '</strong></td>' +
      '<td>' + esc(j.role || '?') + '</td>' +
      '<td><span class="status-badge ' + statusClass + '">' + statusIcon + ' ' + j.status + '</span></td>' +
      '<td>' + stepHtml + (j.error ? '<div class="error-msg">' + esc(j.error) + '</div>' : '') + logHtml + '</td>' +
      '<td>' + pdfLinks + '</td>' +
      '</tr>';
  }).join('');
}

function esc(s) { return String(s).replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

poll();
</script>
</body>
</html>`;
}

const server = http.createServer(handleRequest);
server.listen(PORT, () => {
  console.log(`\n  \u2728 Resume Pipeline Server running`);
  console.log(`  \u{1F310}  Dashboard:  http://localhost:${PORT}/`);
  console.log(`  \u{1F4CB}  Bookmarklet: Drag the link from the dashboard to your bookmarks bar`);
  console.log(`  \u{1F4C1}  Output:      ${resolve(ROOT, 'output')}/\n`);
});

process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  await closeBrowser();
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await closeBrowser();
  process.exit(0);
});
