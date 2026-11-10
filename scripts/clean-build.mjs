#!/usr/bin/env node

import { readFile, readdir, stat, access, unlink } from 'fs/promises';
import { createHash } from 'crypto';
import { resolve, join, dirname, sep } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');
const buildDir = resolve(projectRoot, 'build');
const archiveDir = resolve(projectRoot, 'archive');
const storePath = join(archiveDir, 'applications.json');

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run') || args.includes('-n');
const quiet = args.includes('--quiet') || args.includes('-q');

// Scratch files the pipeline fully owns. All are allowed to be deleted between jobs.
const PHASE1_FILES = [
  'resume.json',
  'resume.tex',
  'resume.html',
  'resume.pdf',
  'report.json',
  'keywords.json',
  'agent-task.md',
  'cover-letter-task.md',
  'motivation-letter-task.md',
  'job-url.txt',
];

// Research notes written by skills before Phase 1. Stale ones must never leak into a new job.
const RESEARCH_FILES = [
  'company-notes.md',
  'lab-notes.md',
  'motivation-meta.json',
  'linkedin-bio.txt',
];

const LETTER_RE = /^(cover-letter|motivation-letter).*\.(txt|html|pdf)$/;

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function isFile(p) {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function assertSafeTarget(target) {
  if (target !== buildDir) {
    throw new Error(`refusing to clean unexpected path: ${target}`);
  }
  if (target === archiveDir || target.startsWith(archiveDir + sep)) {
    throw new Error('refusing to clean inside archive/');
  }
}

// Read-only check: has this exact JD content already been copied into archive/?
async function archivedJdHashes() {
  const hashes = new Set();
  if (!(await exists(storePath))) return { hashes, readable: false };

  let store;
  try {
    store = JSON.parse(await readFile(storePath, 'utf-8'));
  } catch {
    return { hashes, readable: false };
  }
  if (!Array.isArray(store)) return { hashes, readable: false };

  for (const record of store) {
    const relPath = record?.files?.jd;
    if (!relPath) continue;
    const absPath = resolve(archiveDir, relPath);
    if (absPath !== archiveDir && !absPath.startsWith(archiveDir + sep)) continue;
    if (!(await isFile(absPath))) continue;
    try {
      hashes.add(sha256(await readFile(absPath)));
    } catch {
      /* unreadable archive copy: ignore */
    }
  }

  return { hashes, readable: true };
}

async function collect() {
  if (!(await exists(buildDir))) return { removals: [], jdStatus: 'no-build', failed: [] };

  const names = await readdir(buildDir);
  const removals = [];

  for (const name of names) {
    if (name === 'jd.txt') continue;
    if (!PHASE1_FILES.includes(name) && !RESEARCH_FILES.includes(name) && !LETTER_RE.test(name)) continue;
    const full = join(buildDir, name);
    if (!(await isFile(full))) continue;
    removals.push(name);
  }

  // build/jd.txt is removed only when an identical copy already lives in archive/.
  let jdStatus = 'absent';
  const jdPath = join(buildDir, 'jd.txt');
  if (await isFile(jdPath)) {
    const archive = await archivedJdHashes();
    if (!archive.readable) {
      jdStatus = 'kept-no-archive';
    } else if (archive.hashes.has(sha256(await readFile(jdPath)))) {
      removals.push('jd.txt');
      jdStatus = 'removed';
    } else {
      jdStatus = 'kept-not-archived';
    }
  }

  removals.sort();
  return { removals, jdStatus, failed: [] };
}

async function main() {
  assertSafeTarget(buildDir);

  if (!(await exists(buildDir))) {
    console.log('CLEAN BUILD (resume-pipeline)');
    console.log('  build/ missing — nothing to clean.');
    return;
  }

  const { removals, jdStatus } = await collect();
  const failed = [];

  for (const name of removals) {
    const full = join(buildDir, name);
    if (dryRun) continue;
    try {
      await unlink(full);
    } catch (err) {
      failed.push({ name, message: err.message });
    }
  }

  if (quiet) {
    const verb = dryRun ? 'would remove' : 'removed';
    const suffix = jdStatus === 'kept-not-archived'
      ? ' (jd.txt kept: not archived)'
      : jdStatus === 'kept-no-archive'
        ? ' (jd.txt kept: archive unreadable)'
        : '';
    console.log(`clean-build: ${verb} ${removals.length} file(s)${suffix}`);
  } else {
    console.log('CLEAN BUILD (resume-pipeline)');
    if (removals.length) {
      console.log(`  ${dryRun ? 'WOULD REMOVE' : 'REMOVED'} (${removals.length}):`);
      for (const name of removals) console.log(`    ${name}`);
    } else {
      console.log('  build/ already clean.');
    }

    if (jdStatus === 'kept-not-archived') {
      console.log('  KEPT build/jd.txt — no identical copy found in archive/ (fetch it again before Phase 1 if needed).');
    } else if (jdStatus === 'kept-no-archive') {
      console.log('  KEPT build/jd.txt — archive/applications.json missing or unreadable, cannot verify it is archived.');
    }

    if (failed.length) {
      console.log(`  FAILED (${failed.length}):`);
      for (const f of failed) console.log(`    ${f.name}: ${f.message}`);
    }
  }

  if (failed.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`clean-build error: ${err.message}`);
  process.exit(1);
});
