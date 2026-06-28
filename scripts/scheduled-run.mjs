#!/usr/bin/env node
import { readFile } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

async function exists(path) {
  try { await import('fs/promises').then(fs => fs.access(path)); return true; } catch { return false; }
}

const DB_PATH = resolve(projectRoot, 'jobs', 'db.json');

function today() {
  return new Date().toISOString().slice(0, 10);
}

async function loadDb() {
  if (!(await exists(DB_PATH))) return { _meta: { last_run: null }, jobs: [] };
  const raw = await readFile(DB_PATH, 'utf-8');
  return JSON.parse(raw.replace(/^\uFEFF/, ''));
}

async function main() {
  const db = await loadDb();

  if (db._meta.last_run === today()) {
    console.log(`Self-guard: Already ran today (${today()}). Skipping.`);
    return;
  }

  console.log(`[${new Date().toISOString()}] Starting scheduled run...`);

  const { searchJobs } = await import('./search-jobs.mjs');
  const report = await searchJobs({ dryRun: false });

  console.log(`Search complete: ${report.scanned.total} scanned, ${report.newMatches || report.newMatchCount} new matches`);

  if (report.newMatches > 0) {
    try {
      const { sendDigest } = await import('./email-digest.mjs');
      const emailResult = await sendDigest({ dryRun: false });
      console.log(`Digest sent: ${emailResult.sent ? 'yes' : 'no'} (${emailResult.jobCount || 0} jobs)`);
    } catch (emailErr) {
      console.error(`Email failed: ${emailErr.message}`);
      console.log('Jobs saved in DB. Send digest manually later with: npm run digest');
    }
  } else {
    console.log('No new matches. Email skipped.');
  }

  console.log(`[${new Date().toISOString()}] Scheduled run complete.`);
}

main().catch(err => {
  console.error(`scheduled-run error: ${err.message}`);
  process.exit(1);
});
