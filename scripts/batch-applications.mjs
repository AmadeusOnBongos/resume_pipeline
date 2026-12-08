#!/usr/bin/env node

// Bookkeeping only: the agent performs the selected application workflow.
// Durable results live beside the PDFs, so clean:build cannot erase batch progress.
import { access, copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { basename, dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const buildRoot = resolve(projectRoot, 'build');
const outputRoot = resolve(projectRoot, 'output');
const resultsName = 'batch-results.json';

function inside(parent, path) {
  const rel = relative(parent, path);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function text(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label} must be a non-empty string.`);
  return value.trim();
}

function scratchPath(value) {
  const path = resolve(projectRoot, text(value, 'Scratch path'));
  if (!inside(buildRoot, path)) throw new Error('Result and report inputs must be inside build/.');
  return path;
}

function runPath(value) {
  const path = resolve(projectRoot, text(value, '--run'));
  if (!inside(outputRoot, path) && !inside(buildRoot, path)) {
    throw new Error('Batch folders must be inside output/ (or build/ for fixture tests).');
  }
  return path;
}

async function exists(path) {
  try { await access(path); return true; } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function localDate() {
  const date = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const displayPath = (path) => relative(projectRoot, path).split(sep).join('/');
const markdown = (value) => String(value ?? '').replace(/[\r\n]+/g, ' ').replace(/([\\`*_<>\[\]])/g, '\\$1');
const json = async (path) => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));

function renderLog(state) {
  const counts = {
    success: state.entries.filter((item) => item.status === 'success').length,
    failed: state.entries.filter((item) => item.status === 'failed').length,
    pending: state.entries.filter((item) => item.status === 'pending').length,
  };
  const lines = [
    `# Batch application run — ${state.date}`, '',
    `- Input: ${markdown(state.input)}`,
    `- Status: ${state.status}`,
    `- Total: ${state.entries.length}; succeeded: ${counts.success}; failed: ${counts.failed}; pending: ${counts.pending}`,
    '', '## Ordered results', '',
  ];
  for (const entry of state.entries) {
    lines.push(`${entry.index}. **${entry.status.toUpperCase()}** — ${markdown(entry.url)}`);
    if (entry.title) lines.push(`   - Posting: ${markdown(entry.title)}`);
    if (entry.workflow) lines.push(`   - Workflow: ${entry.workflow}; expected documents: ${entry.expectedDocuments.join(', ')}`);
    if (entry.files?.length) lines.push(`   - PDFs: ${entry.files.map((file) => `\`${file}\``).join(', ')}`);
    if (entry.pages) lines.push(`   - CV: ${entry.pages}/2 pages; selected-keyword coverage: ${entry.coverage ?? 'not reported'}%`);
    if (entry.reason) lines.push(`   - Failure: ${markdown(entry.reason)}`);
    if (entry.attempts) lines.push(`   - Attempts: ${markdown(entry.attempts)}`);
    if (entry.note) lines.push(`   - Notes / submission checklist: ${markdown(entry.note)}`);
  }
  lines.push('', '## Bundled PDFs', '');
  const files = state.entries.flatMap((item) => item.files || []);
  lines.push(...(files.length ? files.map((file) => `- \`${file}\``) : ['- None']));
  return `${lines.join('\n')}\n`;
}

async function save(run, state) {
  // These are the permanent batch logs, not per-job scratch files.
  await writeFile(resolve(run, resultsName), `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  await writeFile(resolve(run, 'batch-log.md'), renderLog(state), 'utf8');
}

export async function initialize({ input = 'job-links.txt', 'output-root': destination = 'output' } = {}) {
  const inputPath = resolve(projectRoot, text(input, '--input'));
  if (!inside(projectRoot, inputPath)) throw new Error('The input list must be inside the repository.');
  const urls = (await readFile(inputPath, 'utf8')).replace(/^\uFEFF/, '').split(/\r?\n/)
    .map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));
  if (!urls.length) throw new Error('The input list is empty; no batch folder was created.');
  const parent = resolve(projectRoot, destination);
  if (parent !== outputRoot && !inside(buildRoot, parent)) {
    throw new Error('Custom output roots are allowed only inside build/ for fixture tests.');
  }
  await mkdir(parent, { recursive: true });
  const date = localDate();
  let run;
  for (let suffix = 1; ; suffix += 1) {
    run = resolve(parent, suffix === 1 ? date : `${date}-${suffix}`);
    try { await mkdir(run); break; } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  const state = {
    version: 1, date, input: displayPath(inputPath), status: 'in_progress',
    entries: urls.map((url, index) => {
      try {
        if (!['http:', 'https:'].includes(new URL(url).protocol)) throw new Error('Only HTTP(S) URLs are supported.');
        return { index: index + 1, url, status: 'pending' };
      } catch (error) {
        return { index: index + 1, url, status: 'failed', reason: `Invalid URL: ${error.message}`, attempts: '0; not fetched' };
      }
    }),
  };
  await save(run, state);
  return { run: displayPath(run), log: displayPath(resolve(run, 'batch-log.md')), ...state };
}

async function validatePdf(source, allowedRoot) {
  const path = resolve(projectRoot, text(source, 'PDF path'));
  if (dirname(path) !== allowedRoot || extname(path).toLowerCase() !== '.pdf') {
    throw new Error('Final source PDFs must be directly in output/ (or the fixture output root).');
  }
  const info = await stat(path);
  if (!info.isFile() || (await readFile(path)).subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error(`Not a PDF: ${source}`);
  }
  return path;
}

async function uniqueCopy(source, run) {
  const name = basename(source, extname(source));
  for (let suffix = 1; ; suffix += 1) {
    const file = `${name}${suffix === 1 ? '' : `-${suffix}`}.pdf`;
    try {
      await copyFile(source, resolve(run, file), constants.COPYFILE_EXCL);
      return file;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

export async function record({ run: runArgument, result }) {
  const run = runPath(runArgument);
  const state = await json(resolve(run, resultsName));
  if (state.status !== 'in_progress') throw new Error('This batch is already complete.');
  const update = await json(scratchPath(result));
  const entry = state.entries.find((item) => item.status === 'pending');
  if (!entry || update.index !== entry.index) throw new Error(`Process in input order; next pending item: ${entry?.index ?? 'none'}.`);
  if (!['success', 'failed'].includes(update.status)) throw new Error('Result status must be success or failed.');
  const expected = { industry: ['CV', 'cover letter'], academic: ['CV', 'motivation letter'], 'cv-only': ['CV'] };
  if (update.workflow && !expected[update.workflow]) throw new Error('Workflow must be industry, academic, or cv-only.');
  const completed = {
    ...entry, status: update.status, title: update.title || '', workflow: update.workflow || '',
    expectedDocuments: expected[update.workflow] || [], note: update.note || '',
    attempts: text(update.attempts, 'Attempts / recovery description'), files: [],
  };
  if (update.status === 'failed') {
    completed.reason = text(update.reason, 'Failure reason');
  } else {
    if (!expected[update.workflow]) throw new Error('A successful result requires a workflow.');
    text(update.title, 'Posting title');
    if (update.workflow !== 'cv-only' && !update.letter) throw new Error('Success requires both the CV and the expected letter PDF.');
    if (update.workflow === 'cv-only' && (update.letter || !update.note?.trim())) {
      throw new Error('CV-only needs an omission reason in note and must not include a letter.');
    }
    // Validate the entire document set before copying any file.
    const sources = [await validatePdf(update.cv, dirname(run))];
    if (!basename(sources[0]).startsWith('CV-')) throw new Error('The CV filename must start with CV-.');
    if (update.letter) {
      const letter = await validatePdf(update.letter, dirname(run));
      const prefix = update.workflow === 'academic' ? 'Motivation-Letter-' : 'Cover-Letter-';
      if (basename(letter) !== `${prefix}${basename(sources[0]).slice(3)}`) {
        throw new Error('The letter must match the CV company/role/date and selected letter type.');
      }
      sources.push(letter);
    }
    const report = await json(scratchPath(update.report || 'build/report.json'));
    if (!Number.isInteger(report.pageCount) || report.pageCount < 1 || report.pageCount > 2 ||
        !report.pdf?.path || resolve(projectRoot, report.pdf.path) !== sources[0]) {
      throw new Error('A matching successful CV report with pageCount 1–2 is required.');
    }
    completed.pages = report.pageCount;
    completed.coverage = report.keywordCoveragePct;
    for (const source of sources) completed.files.push(await uniqueCopy(source, run));
  }
  Object.assign(entry, completed);
  await save(run, state);
  return { index: entry.index, status: entry.status, files: entry.files, nextIndex: state.entries.find((item) => item.status === 'pending')?.index ?? null };
}

export async function finish({ run: runArgument }) {
  const run = runPath(runArgument);
  const state = await json(resolve(run, resultsName));
  if (state.entries.some((item) => item.status === 'pending')) throw new Error('Cannot finish a batch with pending items.');
  // A missing bundled PDF must not silently become a completed run.
  for (const entry of state.entries) {
    for (const file of entry.files || []) await access(resolve(run, file));
  }
  state.status = 'complete';
  await save(run, state);
  return {
    run: displayPath(run), log: displayPath(resolve(run, 'batch-log.md')),
    succeeded: state.entries.filter((item) => item.status === 'success').length,
    failed: state.entries.filter((item) => item.status === 'failed').length,
  };
}

export async function preflight() {
  const failures = [];
  const miktex = 'C:\\Users\\haris\\AppData\\Local\\Programs\\MiKTeX\\miktex\\bin\\x64';
  const env = { ...process.env };
  if (process.platform === 'win32') env.PATH = `${miktex};${env.PATH || ''}`;
  const tex = spawnSync('xelatex', ['--version'], { env, encoding: 'utf8', timeout: 15000, windowsHide: true });
  if (tex.error || tex.status !== 0) failures.push('XeLaTeX is unavailable; configure the existing TeX installation.');
  try { await import('js-yaml'); } catch { failures.push('Node dependency js-yaml is unavailable.'); }
  let browser;
  const tempDir = resolve(buildRoot, 'tmp', 'batch-preflight');
  await mkdir(tempDir, { recursive: true });
  try {
    const { chromium } = await import('playwright');
    // Match generate-pdf.mjs: keep browser scratch under build/, including on Linux.
    const previous = Object.fromEntries(['TEMP', 'TMP', 'TMPDIR'].map((key) => [key, process.env[key]]));
    try {
      for (const key of Object.keys(previous)) process.env[key] = tempDir;
      browser = await chromium.launch({ headless: true, timeout: 15000 });
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key]; else process.env[key] = value;
      }
    }
  } catch (error) {
    failures.push(`Playwright Chromium could not launch: ${error.message}`);
  } finally {
    if (browser) await browser.close();
  }
  if (failures.length) throw new Error(`Preflight failed (nothing installed, no applications started):\n${failures.join('\n')}`);
  return { ready: true, checks: ['XeLaTeX', 'js-yaml', 'Playwright Chromium launch'] };
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const options = {};
  const allowed = {
    preflight: [], init: ['input', 'output-root'], status: ['run'],
    record: ['run', 'result'], finish: ['run'],
  };
  if (!allowed[command]) throw new Error('Usage: node scripts/batch-applications.mjs <preflight|init|status|record|finish> [options]');
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].slice(2);
    if (!args[i].startsWith('--') || !allowed[command].includes(key) || !args[i + 1] || args[i + 1].startsWith('--') || key in options) {
      throw new Error(`Invalid option/value: ${args[i]}`);
    }
    options[key] = args[i + 1];
  }
  const action = { preflight, init: initialize, record, finish, status: async ({ run }) => {
    const folder = runPath(run);
    const state = await json(resolve(folder, resultsName));
    await save(folder, state); // Reconstruct Markdown from the durable JSON log after interruption.
    return state;
  } }[command];
  console.log(JSON.stringify(await action(options), null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`batch-applications: ${error.message}`);
    process.exitCode = 1;
  });
}
