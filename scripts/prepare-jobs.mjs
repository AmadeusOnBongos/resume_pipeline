#!/usr/bin/env node
import { readFile, writeFile, mkdir, access } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

async function exists(path) {
  try { await access(path); return true; } catch { return false; }
}

function slugify(value) {
  return String(value || '').trim().toLowerCase().replace(/['"]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

async function loadDb() {
  const p = resolve(projectRoot, 'jobs', 'db.json');
  if (!(await exists(p))) throw new Error('jobs/db.json not found. Run search first.');
  const raw = await readFile(p, 'utf-8');
  return JSON.parse(raw.replace(/^\uFEFF/, ''));
}

async function saveDb(db) {
  await writeFile(resolve(projectRoot, 'jobs', 'db.json'), JSON.stringify(db, null, 2), 'utf-8');
}

async function prepareJob(job) {
  const companySlug = slugify(job.company);
  const roleSlug = slugify(job.role);

  await mkdir(resolve(projectRoot, 'build'), { recursive: true });

  const jdPath = resolve(projectRoot, 'build', `jd-${companySlug}-${roleSlug}.txt`);
  await writeFile(jdPath, job.jdText, 'utf-8');

  const runScript = resolve(projectRoot, 'scripts', 'run.mjs');
  const cmd = `node "${runScript}" --company "${job.company}" --role "${job.role}" --jd "${jdPath}" --skip-cover-letter`;

  console.log(`\n===== Generating task files for: ${job.company} — ${job.role} =====`);
  console.log(`Job ID: ${job.id}`);
  console.log(`JD saved: ${jdPath}`);
  console.log(`Run: ${cmd}`);
  console.log('');

  execSync(cmd, { cwd: projectRoot, stdio: 'inherit' });

  const taskPath = resolve(projectRoot, 'build', 'agent-task.md');
  const coverTaskPath = resolve(projectRoot, 'build', 'cover-letter-task.md');

  console.log(`\nTask files generated:`);
  console.log(`  Resume task:  ${taskPath}`);
  console.log(`  Cover letter: ${coverTaskPath}`);
  console.log(`Next: Generate resume.json from agent-task.md, then run render.`);

  return { jdPath, taskPath, coverTaskPath };
}

async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.error('Usage: node scripts/prepare-jobs.mjs <job-id-1> [job-id-2 ...]');
    console.error('');
    console.error('Options:');
    console.error('  --latest    Prepare jobs from the most recent search results');
    console.error('  --list      List all unseen jobs in DB');
    console.error('  --all       Prepare all jobs that have not been prepared yet');
    console.error('');
    console.error('Examples:');
    console.error('  node scripts/prepare-jobs.mjs a1b2c3d4e5f6');
    console.error('  node scripts/prepare-jobs.mjs --latest');
    process.exit(1);
  }

  const db = await loadDb();
  let jobsToPrepare = [];

  if (args.includes('--latest')) {
    try {
      const newJobsPath = resolve(projectRoot, 'build', 'new-jobs.json');
      const newJobsData = JSON.parse(await readFile(newJobsPath, 'utf-8'));
      jobsToPrepare = newJobsData.jobs || [];
      if (!jobsToPrepare.length) throw new Error('No jobs in latest search');
    } catch {
      const lastRun = db._meta.last_run;
      jobsToPrepare = db.jobs.filter(j => !j.prepared && j.found_date === lastRun);
    }
  } else if (args.includes('--list')) {
    const unprepared = db.jobs.filter(j => !j.prepared);
    const emailed = db.jobs.filter(j => j.emailed && !j.prepared);
    console.log(JSON.stringify({
      totalInDB: db.jobs.length,
      unprepared: unprepared.length,
      emailedUnprepared: emailed.length,
      jobs: emailed.slice(0, 20).map(j => ({
        id: j.id, company: j.company, role: j.role, score: j.score, date: j.found_date
      })),
    }, null, 2));
    return;
  } else if (args.includes('--all')) {
    jobsToPrepare = db.jobs.filter(j => !j.prepared).slice(0, 10);
  } else {
    const ids = new Set(args.filter(a => !a.startsWith('--')));
    jobsToPrepare = db.jobs.filter(j => ids.has(j.id));
    const found = new Set(jobsToPrepare.map(j => j.id));
    const missing = [...ids].filter(id => !found.has(id));
    if (missing.length) console.warn(`Warning: IDs not found in DB: ${missing.join(', ')}`);
  }

  if (!jobsToPrepare.length) {
    console.log('No matching jobs to prepare.');
    return;
  }

  console.log(`Preparing ${jobsToPrepare.length} job(s):`);
  jobsToPrepare.forEach(j => console.log(`  [${j.id}] ${j.company} — ${j.role} (${j.score}%)`));

  const results = [];
  for (const job of jobsToPrepare) {
    try {
      const out = await prepareJob(job);
      job.prepared = true;
      results.push({ id: job.id, company: job.company, role: job.role, status: 'ok', ...out });
    } catch (err) {
      console.error(`Failed for ${job.id} (${job.company}): ${err.message}`);
      results.push({ id: job.id, company: job.company, role: job.role, status: 'error', error: err.message });
    }
  }

  await saveDb(db);

  console.log('\n===== RESULTS =====');
  console.log(JSON.stringify({ total: results.length, results }, null, 2));

  console.log('\nNext steps:');
  console.log('1. For each job, generate build/resume.json from build/agent-task.md');
  console.log('2. Then run: node scripts/run.mjs --continue --cover-letter');
  console.log('3. Generate cover letter text file from build/cover-letter-task.md');
  console.log('4. Then run: node scripts/run.mjs --continue --cover-letter');
  console.log('');
  console.log('Or let the AI agent handle steps 1-4 for all prepared jobs.');
}

main().catch(err => {
  console.error(`prepare-jobs error: ${err.message}`);
  process.exit(1);
});
