#!/usr/bin/env node

import { readFile } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

function getArg(args, name) {
  const idx = args.indexOf(name);
  if (idx === -1) return null;
  return args[idx + 1] ?? null;
}

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[^\p{L}\p{N}\s-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function collectText(resume) {
  const parts = [];
  if (resume?.meta?.showSummary === true) parts.push(resume?.sections?.summary?.text || '');
  for (const job of resume?.sections?.experience?.jobs || []) {
    parts.push(job.company, job.role, job.location, job.start, job.end);
    for (const b of job.bullets || []) parts.push(b);
  }
  for (const p of resume?.sections?.projects?.items || []) {
    parts.push(p.name || p.title, p.techStackLine);
    for (const b of p.descriptionBullets || p.bullets || []) parts.push(b);
  }
  if (resume?.meta?.showPublications === true) {
    for (const e of resume?.sections?.publications?.entries || []) {
      parts.push(e.title, e.status);
      for (const b of e.bullets || []) parts.push(b);
    }
  }
  for (const e of resume?.sections?.education?.items || []) parts.push(e.title, e.org, e.year, e.desc);
  for (const c of resume?.sections?.certifications?.items || []) parts.push(c.title, c.org, c.year);
  for (const s of resume?.sections?.skills?.lines || []) parts.push(s);
  return norm(parts.filter(Boolean).join('\n'));
}

async function main() {
  const args = process.argv.slice(2);
  const resumePath = resolve(projectRoot, getArg(args, '--resume') || 'build/resume.json');
  const keywordsPath = resolve(projectRoot, getArg(args, '--keywords') || 'build/keywords.json');
  const cvPath = resolve(projectRoot, getArg(args, '--cv') || 'user/cv.md');
  const result = await computeKeywordCoverage({ resumePath, keywordsPath, cvPath });
  console.log(JSON.stringify(result, null, 2));
}

export async function computeKeywordCoverage({
  resumePath = resolve(projectRoot, 'build/resume.json'),
  keywordsPath = resolve(projectRoot, 'build/keywords.json'),
  cvPath = resolve(projectRoot, 'user/cv.md'),
} = {}) {
  const resumeRaw = await readFile(resumePath, 'utf-8');
  const resume = JSON.parse(resumeRaw.replace(/^\uFEFF/, ''));
  const keywords = JSON.parse(await readFile(keywordsPath, 'utf-8'));

  const text = collectText(resume);
  const cvText = norm(await readFile(cvPath, 'utf-8'));
  const covered = [];
  const missing = [];
  const injected = [];

  for (const kw of keywords.keywords || []) {
    const k = norm(kw);
    if (!k) continue;
    if (text.includes(k)) {
      covered.push(kw);
      if (!cvText.includes(k)) injected.push(kw);
    } else {
      missing.push(kw);
    }
  }

  const total = covered.length + missing.length;
  const pct = total === 0 ? 0 : Math.round((covered.length / total) * 1000) / 10;

  return { coveragePct: pct, covered, missing, injected, total };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(`keyword-coverage error: ${err.message}`);
    process.exit(1);
  });
}
