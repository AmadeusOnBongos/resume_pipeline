#!/usr/bin/env node

import { readFile, writeFile, mkdir } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import { getCanonicalSummary } from './lib/summary.mjs';
import { escapeHtml, stripProtocol, renderInlineStrong } from './lib/text.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');
const lockedCvTemplatePath = resolve(projectRoot, 'templates/cv-template.html');

function getArg(args, name) {
  const idx = args.indexOf(name);
  if (idx === -1) return null;
  return args[idx + 1] ?? null;
}

function must(value, message) {
  if (value == null || value === '') throw new Error(message);
  return value;
}

function asArray(x) {
  return Array.isArray(x) ? x : [];
}

function toContactLink(url, fallbackLabel) {
  const clean = String(url || '').trim();
  if (!clean) return { url: '#', display: fallbackLabel };
  return { url: clean, display: stripProtocol(clean) };
}

function formatPageWidth(paperFormat) {
  return paperFormat === 'letter' ? '8.5in' : '210mm';
}

function renderContactLine({ phone, email, linkedin, github, portfolio }) {
  const parts = [];
  const addText = (text) => {
    const clean = String(text || '').trim();
    if (clean) parts.push(escapeHtml(clean));
  };
  const addLink = (url, display) => {
    const cleanUrl = String(url || '').trim();
    if (!cleanUrl || cleanUrl === '#') return;
    const cleanDisplay = String(display || '').trim() || stripProtocol(cleanUrl);
    parts.push(`<a href="${escapeHtml(cleanUrl)}">${escapeHtml(cleanDisplay)}</a>`);
  };

  addText(phone);
  if (email) {
    const cleanEmail = String(email).trim();
    if (cleanEmail) parts.push(`<a href="mailto:${escapeHtml(cleanEmail)}">${escapeHtml(cleanEmail)}</a>`);
  }
  addLink(linkedin?.url, linkedin?.display);
  addLink(github?.url, github?.display);
  addLink(portfolio?.url, portfolio?.display);

  return parts.join(' · ');
}

function renderExperience(jobs) {
  return asArray(jobs)
    .map((job) => {
      const period = `${escapeHtml(job.start)} - ${escapeHtml(job.end)}`;
      const location = escapeHtml(job.location || '');
      const bullets = asArray(job.bullets)
        .map((b) => `<li>${renderInlineStrong(b)}</li>`)
        .join('\n');
      return [
        '<div class="job">',
        '  <div class="job-header">',
        `    <div class="job-company">${escapeHtml(job.company)}</div>`,
        `    <div class="job-period">${period}</div>`,
        '  </div>',
        '  <div class="job-subheader">',
        `    <div class="job-role">${renderInlineStrong(job.role)}</div>`,
        `    <div class="job-location">${location}</div>`,
        '  </div>',
        `  <ul>${bullets}</ul>`,
        '</div>',
      ].join('\n');
    })
    .join('\n');
}

function renderProjects(projects) {
  return asArray(projects)
    .map((p) => {
      const bullets = asArray(p.descriptionBullets)
        .map((b) => `<li>${renderInlineStrong(b)}</li>`)
        .join('\n');
      const tech = p.techStackLine
        ? `<div class="project-tech"><strong>Tech Stack:</strong> ${renderInlineStrong(p.techStackLine)}</div>`
        : '';
      return [
        '<div class="project">',
        `  <div><span class="project-title">${escapeHtml(p.name)}</span></div>`,
        `  <ul>${bullets}</ul>`,
        `  ${tech}`,
        '</div>',
      ].join('\n');
    })
    .join('\n');
}

function renderPublications(publications) {
  const entries = asArray(publications?.entries)
    .map((p) => {
      const title = p.url
        ? `<a href="${escapeHtml(p.url)}">${escapeHtml(p.title)}</a>`
        : escapeHtml(p.title);
      const status = p.status ? ` <span class="pub-status">(${escapeHtml(p.status)})</span>` : '';
      const bullets = asArray(p.bullets)
        .map((b) => `<li>${renderInlineStrong(b)}</li>`)
        .join('\n');
      return [
        '<div class="project">',
        `  <div><span class="project-title">${title}</span>${status}</div>`,
        `  <ul>${bullets}</ul>`,
        '</div>',
      ].join('\n');
    })
    .join('\n');
  if (!entries) return '';
  return [
    '<div class="section">',
    '  <div class="section-title">Publications</div>',
    entries,
    '</div>',
  ].join('\n');
}

function renderEducation(items) {
  return asArray(items)
    .map((e) => {
      const year = e.year ? `<div class="edu-year">${escapeHtml(e.year)}</div>` : `<div class="edu-year"></div>`;
      const desc = e.desc ? `<div class="edu-desc">${renderInlineStrong(e.desc)}</div>` : '';
      return [
        '<div class="edu-item">',
        '  <div class="edu-header">',
        `    <div class="edu-title">${escapeHtml(e.title)}</div>`,
        `    ${year}`,
        '  </div>',
        `  <div class="edu-org">${escapeHtml(e.org)}</div>`,
        `  ${desc}`,
        '</div>',
      ].join('\n');
    })
    .join('\n');
}

function renderCertifications(items) {
  return asArray(items)
    .map((c) => {
      const sub = [c.org, c.year].filter((x) => String(x || '').trim()).map((x) => escapeHtml(x)).join(' · ');
      return [
        '<div class="cert-item">',
        `  <div class="cert-title">${escapeHtml(c.title)}</div>`,
        sub ? `  <div class="cert-sub">${sub}</div>` : '',
        '</div>',
      ].join('\n');
    })
    .join('\n');
}

function renderSkills(lines) {
  return [
    '<div class="skills-grid">',
    ...asArray(lines).map((line) => {
      const idx = String(line).indexOf(':');
      if (idx > 0) {
        const cat = line.slice(0, idx).trim();
        const rest = line.slice(idx + 1).trim();
        return `  <div class="skill-item"><span class="skill-category">${escapeHtml(cat)}:</span> ${escapeHtml(rest)}</div>`;
      }
      return `  <div class="skill-item">${escapeHtml(line)}</div>`;
    }),
    '</div>',
  ].join('\n');
}

export async function renderHtml({
  resumePath = resolve(projectRoot, 'build/resume.json'),
  templatePath = lockedCvTemplatePath,
  outputPath = resolve(projectRoot, 'build/resume.html'),
  profilePath = resolve(projectRoot, 'user/profile.yml'),
} = {}) {

  if (resolve(templatePath) !== lockedCvTemplatePath) {
    throw new Error(`CV template is locked to ${lockedCvTemplatePath}`);
  }

  const rawProfile = await readFile(profilePath, 'utf-8');
  const profile = yaml.load(rawProfile) || {};

  const resumeRaw = await readFile(resumePath, 'utf-8');
  const resume = JSON.parse(resumeRaw.replace(/^\uFEFF/, ''));
  const template = await readFile(templatePath, 'utf-8');

  const header = resume?.header || {};
  const headerLinks = header?.links || {};

  // Same engine-owned summary rule as render-latex: canonical text for this headerTitle.
  const canonicalHtml = getCanonicalSummary(profile, resume?.meta?.headerTitle || resume?.meta?.roleTitle);
  const summaryTextHtml = canonicalHtml.text || resume?.sections?.summary?.text || '';

  const name = must(header?.name || profile?.candidate?.full_name, 'Missing resume.header.name or profile candidate.full_name');
  const email = must(header?.email || profile?.candidate?.email, 'Missing resume.header.email or profile candidate.email');
  const phone = String(header?.phone || profile?.candidate?.phone || '').trim();

  const linkedin = toContactLink(headerLinks?.linkedin || profile?.candidate?.linkedin, 'linkedin');
  const github = toContactLink(headerLinks?.github || profile?.candidate?.github, 'github');
  const portfolio = toContactLink(headerLinks?.portfolio || profile?.candidate?.portfolio_url, 'portfolio');

  const paperFormat = resume?.meta?.paperFormat || 'a4';

  const replacements = {
    LANG: resume?.meta?.jdLanguage || 'en',
    PAGE_WIDTH: formatPageWidth(paperFormat),
    NAME: name,
    CONTACT_LINE: renderContactLine({ phone, email, linkedin, github, portfolio }),
    SECTION_SUMMARY: 'Professional Summary',
    SUMMARY_TEXT: renderInlineStrong(summaryTextHtml),
    SECTION_EXPERIENCE: 'Work Experience',
    EXPERIENCE: renderExperience(resume?.sections?.experience?.jobs),
    SECTION_PROJECTS: 'Projects',
    PROJECTS: renderProjects(resume?.sections?.projects?.items),
    PUBLICATIONS_SECTION: renderPublications(resume?.sections?.publications),
    SECTION_EDUCATION: 'Education',
    EDUCATION: renderEducation(resume?.sections?.education?.items),
    SECTION_CERTIFICATIONS: 'Certifications',
    CERTIFICATIONS: renderCertifications(resume?.sections?.certifications?.items),
    SECTION_SKILLS: 'Skills',
    SKILLS: renderSkills(resume?.sections?.skills?.lines),
  };

  let html = template;
  const htmlSlots = new Set(['CONTACT_LINE', 'SUMMARY_TEXT', 'EXPERIENCE', 'PROJECTS', 'PUBLICATIONS_SECTION', 'EDUCATION', 'CERTIFICATIONS', 'SKILLS']);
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
  const resumePath = resolve(projectRoot, getArg(args, '--resume') || 'build/resume.json');
  if (getArg(args, '--template')) {
    throw new Error(`--template is not supported. CV template is locked to ${lockedCvTemplatePath}`);
  }
  const outputPath = resolve(projectRoot, getArg(args, '--out') || 'build/resume.html');
  const profilePath = resolve(projectRoot, getArg(args, '--profile') || 'user/profile.yml');
  const out = await renderHtml({ resumePath, outputPath, profilePath });
  console.log(out);
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(`render-html error: ${err.message}`);
    process.exit(1);
  });
}
