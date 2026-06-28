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

export async function validateCoverLetter({ path, minWords = 250, maxWords = 400 } = {}) {
  const raw = await readFile(path, 'utf-8');
  const words = countWords(raw);
  const errors = [];
  if (words < minWords) errors.push(`too short: ${words} words (min ${minWords})`);
  if (words > maxWords) errors.push(`too long: ${words} words (max ${maxWords})`);
  if (raw.includes('—')) errors.push('contains em dash (—), which is disallowed');
  return { ok: errors.length === 0, words, errors };
}

async function main() {
  const args = process.argv.slice(2);
  const inPath = resolve(projectRoot, args[0] || 'build/cover-letter.txt');
  const res = await validateCoverLetter({ path: inPath });
  if (!res.ok) {
    console.error(`cover-letter validation failed: ${res.errors.join('; ')}`);
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, words: res.words, path: inPath }, null, 2));
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(`validate-cover-letter error: ${err.message}`);
    process.exit(1);
  });
}

