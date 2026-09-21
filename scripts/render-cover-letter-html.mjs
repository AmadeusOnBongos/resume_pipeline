#!/usr/bin/env node

import { readFile, writeFile, mkdir } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import { escapeHtml, stripProtocol } from './lib/text.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

function getArg(args, name) {
  const idx = args.indexOf(name);
  if (idx === -1) return null;
  return args[idx + 1] ?? null;
}

function must(value, message) {
  if (value == null || value === '') throw new Error(message);
  return value;
}

function toContactLink(url, fallbackLabel) {
  const clean = String(url || '').trim();
  if (!clean) return { url: '#', display: fallbackLabel };
  return { url: clean, display: stripProtocol(clean) };
}

function formatPageWidth(paperFormat) {
  return paperFormat === 'letter' ? '8.5in' : '210mm';
}

function todayLong() {
  const d = new Date();
  return d.toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: '2-digit' });
}

function renderParagraphHtml(p) {
  const lines = String(p || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/g)
    .map((l) => l.trimEnd());
  const html = lines.map((l) => escapeHtml(l)).join('<br/>');
  const trimmed = String(p || '').trim();
  const isSignature = /^sincerely,?/i.test(trimmed) || /^kind regards,?/i.test(trimmed) || /^best regards,?/i.test(trimmed);
  const klass = isSignature ? 'para signature' : 'para';
  return `<div class="${klass}">${html}</div>`;
}

function wrapParagraphs(text) {
  const raw = String(text || '').replace(/^\uFEFF/, '');
  const paras = raw
    .split(/\r?\n\s*\r?\n/g)
    .map((p) => p.trim())
    .filter(Boolean);
  return paras.map((p) => renderParagraphHtml(p)).join('\n');
}

export async function renderCoverLetterHtml({
  coverLetterPath = resolve(projectRoot, 'build/cover-letter.txt'),
  templatePath = resolve(projectRoot, 'templates/cover-letter-template.html'),
  outputPath = resolve(projectRoot, 'build/cover-letter.html'),
  profilePath = resolve(projectRoot, 'user/profile.yml'),
  resumePath = null,
  paperFormat = 'a4',
  dateText = todayLong(),
  recipient = '',
  subject = '',
} = {}) {

  const rawProfile = await readFile(profilePath, 'utf-8');
  const profile = yaml.load(rawProfile) || {};

  const template = await readFile(templatePath, 'utf-8');
  const bodyText = await readFile(coverLetterPath, 'utf-8');

  let resumeHeader = null;
  if (resumePath) {
    try {
      const resumeRaw = await readFile(resolve(projectRoot, resumePath), 'utf-8');
      const resume = JSON.parse(String(resumeRaw || '').replace(/^\uFEFF/, ''));
      resumeHeader = resume?.header || null;
    } catch {
      resumeHeader = null;
    }
  }

  const name = must(resumeHeader?.name || profile?.candidate?.full_name, 'Missing resume.header.name or profile candidate.full_name');
  const email = must(resumeHeader?.email || profile?.candidate?.email, 'Missing resume.header.email or profile candidate.email');
  const location = must(resumeHeader?.location || profile?.candidate?.location, 'Missing resume.header.location or profile candidate.location');
  const phone = String(resumeHeader?.phone || profile?.candidate?.phone || '').trim();

  const linkedin = toContactLink(profile?.candidate?.linkedin, 'linkedin');
  const github = toContactLink(profile?.candidate?.github, 'github');

  const replacements = {
    LANG: 'en',
    PAGE_WIDTH: formatPageWidth(paperFormat),
    NAME: name,
    EMAIL: email,
    PHONE: phone,
    LOCATION: location,
    LINKEDIN_URL: linkedin.url,
    LINKEDIN_DISPLAY: linkedin.display,
    GITHUB_URL: github.url,
    GITHUB_DISPLAY: github.display,
    DATE: dateText,
    RECIPIENT: recipient,
    SUBJECT: subject,
    BODY: wrapParagraphs(bodyText),
  };

  let html = template;
  const htmlSlots = new Set(['BODY']);
  for (const [key, value] of Object.entries(replacements)) {
    const safe = htmlSlots.has(key) ? String(value ?? '') : escapeHtml(String(value ?? ''));
    html = html.replaceAll(`{{${key}}}`, safe);
  }

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, html, 'utf-8');
  return outputPath;
}

async function main() {
  const args = process.argv.slice(2);
  const coverLetterPath = resolve(projectRoot, getArg(args, '--in') || 'build/cover-letter.txt');
  const templatePath = resolve(projectRoot, getArg(args, '--template') || 'templates/cover-letter-template.html');
  const outputPath = resolve(projectRoot, getArg(args, '--out') || 'build/cover-letter.html');
  const profilePath = resolve(projectRoot, getArg(args, '--profile') || 'user/profile.yml');
  const paperFormat = getArg(args, '--format') || 'a4';
  const out = await renderCoverLetterHtml({ coverLetterPath, templatePath, outputPath, profilePath, paperFormat });
  console.log(out);
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(`render-cover-letter-html error: ${err.message}`);
    process.exit(1);
  });
}
