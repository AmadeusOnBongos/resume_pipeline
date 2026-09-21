#!/usr/bin/env node

import { readFile, readdir, stat, access } from 'fs/promises';
import { resolve, join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execFileSync } from 'child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');
const buildDir = join(projectRoot, 'build');
const outputDir = join(projectRoot, 'output');
const archiveDir = join(projectRoot, 'archive');
const storePath = join(archiveDir, 'applications.json');

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

async function fileInfo(p) {
  try {
    const s = await stat(p);
    return { size: s.size, mtime: s.mtimeMs };
  } catch {
    return null;
  }
}

function wordsOf(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

async function gitDirtyCount() {
  try {
    const out = execFileSync('git', ['status', '--short'], { cwd: projectRoot, encoding: 'utf-8' });
    return out.split('\n').filter((l) => l.trim() !== '').length;
  } catch {
    return -1;
  }
}

async function main() {
  const out = [];
  out.push('STATE (resume-pipeline)');

  if (!(await exists(buildDir))) {
    out.push('  build/ missing — nothing generated yet.');
    return print(out);
  }

  const agentTask = await fileInfo(join(buildDir, 'agent-task.md'));
  const jd = await fileInfo(join(buildDir, 'jd.txt'));
  const resumeJson = await fileInfo(join(buildDir, 'resume.json'));
  const report = await fileInfo(join(buildDir, 'report.json'));
  const keywords = await fileInfo(join(buildDir, 'keywords.json'));
  const coverTxts = (await readdir(buildDir)).filter((f) => (f.startsWith('cover-letter-') || f.startsWith('motivation-letter-')) && f.endsWith('.txt'));

  out.push('  CURRENT JOB (build/):');
  const label = (f) => `    ${f.padEnd(24)}`;
  if (jd) out.push(`${label('jd.txt')}present (${fmtBytes(jd.size)})`);
  if (agentTask) {
    const stale = resumeJson && resumeJson.mtime < agentTask.mtime ? '  <-- resume.json/letter below may be STALE (previous job)' : '';
    out.push(`${label('agent-task.md')}present (${fmtBytes(agentTask.size)})${stale}`);
  } else {
    out.push(`${label('agent-task.md')}MISSING — run Phase 1 first`);
  }
  out.push(`${label('resume.json')}${resumeJson ? `present (${fmtBytes(resumeJson.size)})` : 'missing'}`);
  const cover = [];
  for (const f of coverTxts) {
    const info = await fileInfo(join(buildDir, f));
    if (!info) continue;
    const text = await readFile(join(buildDir, f), 'utf-8');
    cover.push({ f, info, words: wordsOf(text) });
  }
  cover.sort((a, b) => b.info.mtime - a.info.mtime);
  if (!cover.length) {
    out.push(`${label('letter txt')}missing`);
  } else {
    const recent = cover.slice(0, 2);
    for (const c of recent) {
      const stale = agentTask && c.info.mtime < agentTask.mtime ? '  <-- stale (previous job)' : '';
      out.push(`${label(c.f.slice(0, 24))}present (${fmtBytes(c.info.size)}, ${c.words} words)${stale}`);
    }
    const extra = cover.length - recent.length;
    if (extra > 0) out.push(`    ... +${extra} older cover/motivation letters left over from previous runs (safe to delete)`);
  }
  if (report) {
    let summary = `present (${fmtBytes(report.size)})`;
    try {
      const r = JSON.parse(await readFile(join(buildDir, 'report.json'), 'utf-8'));
      summary += ` | coverage ${r.keywordCoveragePct}%, ${r.keywordInjected} injected`;
    } catch {}
    if (resumeJson && report.mtime < resumeJson.mtime) summary += '  <-- STALE vs resume.json';
    out.push(`${label('report.json')}${summary}`);
  } else {
    out.push(`${label('report.json')}missing`);
  }
  if (keywords) out.push(`${label('keywords.json')}present (${fmtBytes(keywords.size)})`);

  if (await exists(storePath)) {
    try {
      const store = JSON.parse(await readFile(storePath, 'utf-8'));
      const recs = (store || []).slice(-3).reverse();
      out.push('  LAST APPLICATIONS:');
      if (!recs.length) out.push('    (none)');
      for (const r of recs) {
        out.push(`    ${r.dateApplied}  ${r.company} — ${r.role}  (coverage ${r.keywordCoveragePct}%)`);
      }
    } catch {
      out.push('  archive/applications.json unreadable');
    }
  }

  if (await exists(outputDir)) {
    const pdfs = (await readdir(outputDir)).filter((f) => f.endsWith('.pdf'));
    const pdfInfo = [];
    for (const f of pdfs) {
      const info = await fileInfo(join(outputDir, f));
      if (info) pdfInfo.push({ f, info });
    }
    pdfInfo.sort((a, b) => b.info.mtime - a.info.mtime);
    if (pdfInfo.length) {
      out.push('  LATEST PDFs (output/):');
      for (const { f, info } of pdfInfo.slice(0, 3)) {
        out.push(`    ${f} (${fmtBytes(info.size)})`);
      }
    }
  }

  const dirty = await gitDirtyCount();
  out.push(dirty >= 0 ? `  GIT: ${dirty} uncommitted change(s)` : '  GIT: n/a');

  print(out);
}

function print(lines) {
  console.log(lines.join('\n'));
}

main().catch((err) => {
  console.error(`state error: ${err.message}`);
  process.exit(1);
});