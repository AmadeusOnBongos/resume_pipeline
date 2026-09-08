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

function countWords(text) {
  return String(text || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

const BLOCKLIST = [
  'hope this email finds you well',
  'i am writing to express my interest',
  'to express my interest',
  'i am reaching out',
  "i'm reaching out",
  'i would love the opportunity',
  'i am excited about',
  "i'm excited about",
  'thank you for your time and consideration',
  'looking forward to hearing from you',
  'look forward to hearing from you',
  'passionate about',
  'i am confident that',
  'it would be a pleasure',
  'please find attached',
  'highly motivated',
  'cutting-edge',
  'cutting edge',
  'groundbreaking',
  'world-class',
];

const EMOJI_RE =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}\u{1F1E6}-\u{1F1FF}]/u;

export async function validateColdEmail({ path, minWords = 120, maxWords = 300 } = {}) {
  const raw = await readFile(path, 'utf-8');
  const text = String(raw || '').replace(/^\uFEFF/, '');
  const body = text.trim();
  const words = countWords(body);
  const lower = body.toLowerCase();
  const errors = [];

  if (words < minWords) errors.push(`too short: ${words} words (min ${minWords})`);
  if (words > maxWords) errors.push(`too long: ${words} words (max ${maxWords})`);

  const lines = body.split(/\r?\n/);
  if (!lines.some((l) => /^subject\s*:/i.test(l))) errors.push('missing a "Subject:" line');

  if (!/attach|enclos/i.test(body)) errors.push('body does not reference an attached CV (use "attached"/"enclosed")');
  if (body.includes('—') || body.includes('–')) errors.push('contains an em/en dash (—/–), which is disallowed');
  if (/[\u201C\u201D\u2018\u2019]/.test(body)) errors.push('contains smart quotes, which are disallowed');

  for (const phrase of BLOCKLIST) {
    if (lower.includes(phrase)) {
      errors.push(`contains robotic/AI-sounding phrase: "${phrase}"`);
      break;
    }
  }

  if (EMOJI_RE.test(body)) errors.push('contains emoji, which are disallowed');

  return { ok: errors.length === 0, words, errors };
}

async function main() {
  const args = process.argv.slice(2);
  const positional = args.filter((a) => !a.startsWith('-'));
  const inPath = resolve(projectRoot, positional[0] || 'outreach/cold-email.txt');
  const minWords = Number(getArg(args, '--min')) || 120;
  const maxWords = Number(getArg(args, '--max')) || 300;
  const res = await validateColdEmail({ path: inPath, minWords, maxWords });
  if (!res.ok) {
    console.error(`cold-email validation failed: ${res.errors.join('; ')}`);
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, words: res.words, path: inPath }, null, 2));
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(`validate-cold-email error: ${err.message}`);
    process.exit(1);
  });
}