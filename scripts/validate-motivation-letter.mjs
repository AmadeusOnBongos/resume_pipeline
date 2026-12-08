#!/usr/bin/env node

import { readFile } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

function countWords(text) {
  return String(text || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function getArg(args, name) {
  const idx = args.indexOf(name);
  if (idx === -1) return null;
  return args[idx + 1] ?? null;
}

const SELF_REFERENCE_PATTERNS = [
  /\bgenerated this application\b/i,
  /\bthis (application|resume|cover letter|letter) (was|is|has been) (generated|written|produced|created) (by|with)\b/i,
  /\b(an? )?AI (wrote|generated|produced) this\b/i,
];

export async function validateMotivationLetter({ path, minWords = 400, maxWords = 500 } = {}) {
  const raw = await readFile(path, 'utf-8');
  const body = String(raw || '').replace(/^\uFEFF/, '');
  const words = countWords(raw);
  const errors = [];
  const firstLine = (body.split(/\r?\n/).find((l) => l.trim()) || '').trim();
  if (!/^Dear\b/i.test(firstLine)) {
    errors.push("must start with the greeting (e.g. 'Dear Dr. ...'); sender/recipient/date/subject are injected by the template and must not appear in the body");
  }
  if (/^\s*(subject|betreff)\s*:/im.test(body)) {
    errors.push('contains a Subject/Betreff line; the subject is injected by the template and must not be in the body');
  }
  if (words < minWords) errors.push(`too short: ${words} words (min ${minWords})`);
  if (words > maxWords) errors.push(`too long: ${words} words (max ${maxWords})`);
  if (raw.includes('—')) errors.push('contains em dash (—), which is disallowed');
  for (const re of SELF_REFERENCE_PATTERNS) {
    if (re.test(raw)) errors.push(`implies the application was AI-generated ("${re.source}"), which is disallowed`);
  }
  return { ok: errors.length === 0, words, errors };
}

async function main() {
  const args = process.argv.slice(2);
  const inPath = resolve(projectRoot, args[0] || 'build/motivation-letter.txt');
  const minWords = Number(getArg(args, '--min-words')) || 400;
  const maxWords = Number(getArg(args, '--max-words')) || 500;
  const res = await validateMotivationLetter({ path: inPath, minWords, maxWords });
  if (!res.ok) {
    console.error(`motivation-letter validation failed: ${res.errors.join('; ')}`);
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, words: res.words, path: inPath }, null, 2));
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(`validate-motivation-letter error: ${err.message}`);
    process.exit(1);
  });
}