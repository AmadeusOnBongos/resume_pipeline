#!/usr/bin/env node
import { readFile, writeFile, access, mkdir } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createTransport } from 'nodemailer';
import yaml from 'js-yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

async function exists(path) {
  try { await access(path); return true; } catch { return false; }
}

async function loadProfile() {
  const raw = await readFile(resolve(projectRoot, 'user', 'profile.yml'), 'utf-8');
  return yaml.load(raw) || {};
}

async function loadReport() {
  const p = resolve(projectRoot, 'build', 'search-report.json');
  if (!(await exists(p))) return null;
  return JSON.parse(await readFile(p, 'utf-8'));
}

async function loadNewJobs() {
  const p = resolve(projectRoot, 'build', 'new-jobs.json');
  if (!(await exists(p))) return null;
  return JSON.parse(await readFile(p, 'utf-8'));
}

async function loadDb() {
  const p = resolve(projectRoot, 'jobs', 'db.json');
  if (!(await exists(p))) return { _meta: {}, jobs: [] };
  const raw = await readFile(p, 'utf-8');
  return JSON.parse(raw.replace(/^\uFEFF/, ''));
}

async function saveDb(db) {
  await writeFile(resolve(projectRoot, 'jobs', 'db.json'), JSON.stringify(db, null, 2), 'utf-8');
}

function renderSummaryHtml(report) {
  if (!report) return '';
  const scanned = report.scanned || {};
  const failed = report.failed || {};
  const sourceKeys = [...new Set([...Object.keys(scanned), ...Object.keys(failed)])];
  const totalScanned = Object.values(scanned).reduce((a, b) => a + b, 0);
  const totalFailed = sourceKeys.filter(k => failed[k]).length;
  const duplicates = report.duplicateCount || 0;
  const dealbreakers = report.dealbreakerCount || 0;
  const lowScore = report.lowScoreCount || 0;
  const newMatches = report.newMatches || 0;
  const companies = report.companyList || [];

  const sourceRows = sourceKeys.map(source =>
    `<tr><td style="padding:8px 12px;border:1px solid #ddd;text-transform:capitalize;">${source}</td><td style="padding:8px 12px;border:1px solid #ddd;text-align:right;">${scanned[source] || 0}</td><td style="padding:8px 12px;border:1px solid #ddd;text-align:right;">${failed[source] ? (typeof failed[source] === 'string' ? failed[source] : 'Yes') : '-'}</td></tr>`
  ).join('');

  return `
    <table style="border-collapse:collapse;width:100%;margin:16px 0;font-size:13px;">
      <tr style="background:#f5f5f5;"><td style="padding:8px 12px;border:1px solid #ddd;font-weight:600;">Source</td><td style="padding:8px 12px;border:1px solid #ddd;text-align:right;font-weight:600;">Scanned</td><td style="padding:8px 12px;border:1px solid #ddd;font-weight:600;">Status</td></tr>
      ${sourceRows}
      <tr style="background:#f0f7ff;"><td style="padding:8px 12px;border:1px solid #ddd;font-weight:600;">Total</td><td style="padding:8px 12px;border:1px solid #ddd;text-align:right;font-weight:600;">${totalScanned}</td><td style="padding:8px 12px;border:1px solid #ddd;text-align:right;font-weight:600;">${totalFailed ? `${totalFailed} failed` : 'OK'}</td></tr>
    </table>

    <table style="border-collapse:collapse;width:100%;margin:16px 0;font-size:13px;">
      <tr><td style="padding:6px 12px;border:1px solid #ddd;">Duplicates (already seen)</td><td style="padding:6px 12px;border:1px solid #ddd;text-align:right;">${duplicates}</td></tr>
      <tr><td style="padding:6px 12px;border:1px solid #ddd;">Filtered (deal-breakers)</td><td style="padding:6px 12px;border:1px solid #ddd;text-align:right;">${dealbreakers}</td></tr>
      <tr><td style="padding:6px 12px;border:1px solid #ddd;">Below score threshold</td><td style="padding:6px 12px;border:1px solid #ddd;text-align:right;">${lowScore}</td></tr>
      <tr style="background:#e8f5e9;"><td style="padding:6px 12px;border:1px solid #ddd;font-weight:600;">New matches this run</td><td style="padding:6px 12px;border:1px solid #ddd;text-align:right;font-weight:600;">${newMatches}</td></tr>
    </table>

    <p style="font-size:13px;color:#555;">Companies seen: <strong>${companies.join(', ')}</strong></p>
  `;
}

function renderJobCardHtml(job, index) {
  const scoreColor = job.score >= 75 ? '#2e7d32' : job.score >= 50 ? '#f57f17' : '#c62828';
  const fitLabel = job.fit === 'primary' ? 'Primary' : 'Secondary';
  const fitColor = job.fit === 'primary' ? '#1565c0' : '#6a1b9a';
  const snippet = (job.jdText || '').slice(0, 300).replace(/\n+/g, ' ').trim();

  return `
    <div style="border:1px solid #e0e0e0;border-radius:8px;padding:16px;margin:12px 0;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;">
        <div>
          <span style="display:inline-block;background:${scoreColor};color:#fff;font-weight:700;font-size:13px;padding:2px 10px;border-radius:12px;margin-bottom:6px;">${job.score}%</span>
          <span style="display:inline-block;background:${fitColor};color:#fff;font-size:11px;padding:2px 8px;border-radius:10px;margin-left:6px;">${fitLabel}</span>
        </div>
      </div>
      <h3 style="margin:8px 0 4px;font-size:16px;">${escapeHtml(job.role)}</h3>
      <p style="margin:0 0 4px;font-size:14px;color:#333;"><strong>${escapeHtml(job.company)}</strong> &mdash; ${escapeHtml(job.location || 'Location N/A')}</p>
      <p style="margin:0 0 8px;font-size:12px;color:#666;">
        Archetype: ${escapeHtml(job.archetype || 'General')} &bull;
        Source: ${job.source} &bull;
        ID: <code style="background:#f5f5f5;padding:1px 4px;border-radius:3px;">${job.id}</code>
      </p>
      <p style="margin:0 0 8px;font-size:13px;color:#444;line-height:1.4;">${escapeHtml(snippet)}...</p>
      <p style="margin:0;font-size:12px;">
        <a href="${escapeHtml(job.url)}" style="color:#1565c0;">View original posting &rarr;</a>
      </p>
    </div>
  `;
}

function escapeHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function buildHtmlEmail(report, newJobsData) {
  const date = newJobsData?.date || new Date().toISOString().slice(0, 10);
  const jobs = newJobsData?.jobs || [];

  const summaryHtml = renderSummaryHtml(report);
  const topJobs = [...jobs].sort((a, b) => b.score - a.score).slice(0, 15);
  const jobCards = topJobs.map((j, i) => renderJobCardHtml(j, i + 1)).join('\n');

  const ids = topJobs.map(j => j.id).join(' ');

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:640px;margin:0 auto;padding:20px;color:#333;">
  <div style="border-bottom:3px solid #1565c0;padding-bottom:12px;margin-bottom:20px;">
    <h1 style="margin:0;font-size:22px;color:#1565c0;">&#x1F3AF; Daily Job Matches</h1>
    <p style="margin:4px 0 0;font-size:14px;color:#666;">${date} &mdash; Resume Pipeline</p>
  </div>

  <h2 style="font-size:18px;margin:0 0 8px;">&#x1F4CA; Scan Report</h2>
  ${summaryHtml}

  <h2 style="font-size:18px;margin:24px 0 8px;">&#x2B50; Top Matches</h2>
  ${jobs.length ? jobCards : '<p style="color:#888;">No new matches found today.</p>'}

  <div style="border-top:1px solid #e0e0e0;margin-top:24px;padding-top:16px;font-size:13px;color:#555;">
    <p><strong>To apply</strong>, reply with the job IDs you want prepared:</p>
    <pre style="background:#f5f5f5;padding:8px 12px;border-radius:6px;font-size:13px;">npm run prepare ${ids || '<id1> <id2> ...'}</pre>
    <p style="font-size:12px;color:#999;">This pipeline runs daily. Configured for Muhammad Haris Owais Ahmed.</p>
  </div>
</body>
</html>`;
}

function buildTextEmail(report, newJobsData) {
  const date = newJobsData?.date || new Date().toISOString().slice(0, 10);
  const jobs = (newJobsData?.jobs || []).sort((a, b) => b.score - a.score).slice(0, 15);
  const r = report || {};

  const lines = [];
  lines.push(`DAILY JOB MATCHES — ${date}`);
  lines.push('='.repeat(40));
  lines.push('');
  lines.push('SCAN REPORT');
  const scanKeys = r.scanned ? Object.keys(r.scanned) : [];
  if (scanKeys.length) {
    for (const source of scanKeys) {
      const s = r.scanned?.[source] || 0;
      const f = r.failed?.[source];
      lines.push(`${source.padEnd(10)} ${s} scanned${f ? ` (${typeof f === 'string' ? f : 'failed'})` : ''}`);
    }
  } else {
    lines.push('(no sources scanned)');
  }
  lines.push(`Total:    ${r.total || 0} jobs`);
  lines.push('');
  lines.push(`Duplicates:     ${r.duplicateCount || 0}`);
  lines.push(`Deal-breakers:  ${r.dealbreakerCount || 0}`);
  lines.push(`Below threshold: ${r.lowScoreCount || 0}`);
  lines.push(`New matches:    ${r.newMatches || 0}`);
  lines.push(`Companies: ${(r.companyList || []).join(', ')}`);
  lines.push('');
  lines.push('TOP MATCHES');
  lines.push('-'.repeat(40));

  for (const job of jobs) {
    lines.push('');
    lines.push(`[${job.score}%] ${job.company} — ${job.role}`);
    lines.push(`  Location: ${job.location || 'N/A'}`);
    lines.push(`  Archetype: ${job.archetype || 'General'} (${job.fit})`);
    lines.push(`  Source: ${job.source}`);
    lines.push(`  ID: ${job.id}`);
    lines.push(`  URL: ${job.url}`);
  }

  lines.push('');
  lines.push('-'.repeat(40));
  lines.push('Reply with IDs to prepare CVs:');
  lines.push(`npm run prepare ${jobs.map(j => j.id).join(' ')}`);

  return lines.join('\n');
}

export async function sendDigest({ dryRun = false } = {}) {
  const profile = await loadProfile();
  const emailConfig = profile.email;
  if (!emailConfig?.smtp_user || !emailConfig?.smtp_host) {
    throw new Error('Email config not found in user/profile.yml. Set email.smtp_user, email.smtp_host, and RESUME_PIPELINE_SMTP_PASS env var.');
  }

  const smtpPass = process.env.RESUME_PIPELINE_SMTP_PASS;
  if (!smtpPass) {
    throw new Error('RESUME_PIPELINE_SMTP_PASS environment variable not set.');
  }

  const report = await loadReport();
  const newJobsData = await loadNewJobs();
  if (!newJobsData || !newJobsData.jobs?.length) {
    const msg = 'No new jobs to email.';
    console.log(msg);
    return { sent: false, reason: msg };
  }

  const recipient = emailConfig.digest_recipient || emailConfig.smtp_user;
  const html = buildHtmlEmail(report, newJobsData);
  const text = buildTextEmail(report, newJobsData);

  if (dryRun) {
    const topCount = Math.min(newJobsData.jobs.length, 15);
    console.log(`=== DRY RUN: Would email top ${topCount} of ${newJobsData.jobs.length} jobs to ${recipient} ===`);
    console.log(text);
    return { sent: false, dryRun: true };
  }

  const transporter = createTransport({
    host: emailConfig.smtp_host,
    port: emailConfig.smtp_port || 587,
    secure: (emailConfig.smtp_port || 587) === 465,
    auth: {
      user: emailConfig.smtp_user,
      pass: smtpPass,
    },
  });

  const info = await transporter.sendMail({
    from: `"Resume Pipeline" <${emailConfig.smtp_user}>`,
    to: recipient,
    subject: `\u{1F3AF} Daily Job Matches — ${newJobsData.date} (top 15 of ${newJobsData.jobs.length} new)`,
    text,
    html,
  });

  const db = await loadDb();
  const sendIds = new Set(newJobsData.jobs.map(j => j.id));
  for (const job of db.jobs) {
    if (sendIds.has(job.id)) {
      job.emailed = true;
      job.emailed_date = new Date().toISOString().slice(0, 10);
    }
  }
  await saveDb(db);

  const topCount = Math.min(newJobsData.jobs.length, 15);
  console.log(`Digest sent: ${info.messageId} (top ${topCount} of ${newJobsData.jobs.length} jobs to ${recipient})`);
  return { sent: true, messageId: info.messageId, jobCount: topCount, totalJobs: newJobsData.jobs.length };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const result = await sendDigest({ dryRun });
  console.log(JSON.stringify(result, null, 2));
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch(err => {
    console.error(`email-digest error: ${err.message}`);
    process.exit(1);
  });
}
