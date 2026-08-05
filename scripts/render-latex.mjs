#!/usr/bin/env node

import { readFile, writeFile, mkdir } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');
const lockedTemplatePath = resolve(projectRoot, 'templates', 'cv-template.tex');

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

function escapeLatex(text) {
  return String(text ?? '')
    .replace(/[&%$#_{}]/g, (ch) => '\\' + ch)
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

function renderInlineStrongLatex(text) {
  const raw = String(text ?? '');
  const parts = raw.split('**');
  if (parts.length < 3) return escapeLatex(raw);

  return parts
    .map((part, idx) => {
      const escaped = escapeLatex(part);
      if (idx % 2 === 1) return `\\textbf{${escaped}}`;
      return escaped;
    })
    .join('');
}

function renderExperience(jobs) {
  return asArray(jobs)
    .map((job) => {
      const period = `${escapeLatex(job.start)} -- ${escapeLatex(job.end)}`;
      const location = job.location ? escapeLatex(job.location) : '';
      const bullets = asArray(job.bullets)
        .map((b) => `\\item ${renderInlineStrongLatex(b)}`)
        .join('\n');

      const locationPart = location ? `\\\\ \\textit{${escapeLatex(job.company)}, ${location}}` : `\\\\ \\textit{${escapeLatex(job.company)}}`;

      return [
        `\\noindent \\textbf{${escapeLatex(job.role)} \\hfill ${period}}`,
        locationPart,
        '',
        '\\begin{itemize}',
        bullets,
        '\\end{itemize}',
        '',
        '\\vspace{0.25cm}',
      ].join('\n');
    })
    .join('\n');
}

function renderProjects(projects) {
  return asArray(projects)
    .map((p) => {
      const bullets = asArray(p.descriptionBullets)
        .map((b) => `\\item ${renderInlineStrongLatex(b)}`)
        .join('\n');
      const tech = p.techStackLine
        ? `\\\\ \\textit{Tech Stack: ${renderInlineStrongLatex(p.techStackLine)}}`
        : '';

      return [
        `\\noindent \\textbf{${escapeLatex(p.name)}}${tech}`,
        '',
        '\\begin{itemize}',
        bullets,
        '\\end{itemize}',
        '',
        '\\vspace{0.2cm}',
      ].join('\n');
    })
    .join('\n');
}

export async function renderLatex({
  resumePath = resolve(projectRoot, 'build', 'resume.json'),
  templatePath = lockedTemplatePath,
  outputPath = resolve(projectRoot, 'build', 'resume.tex'),
} = {}) {
  if (resolve(templatePath) !== lockedTemplatePath) {
    throw new Error(`LaTeX template is locked to ${lockedTemplatePath}`);
  }

  const resumeRaw = await readFile(resumePath, 'utf-8');
  const resume = JSON.parse(resumeRaw.replace(/^\uFEFF/, ''));
  const template = await readFile(templatePath, 'utf-8');

  const roleTitle = must(resume?.meta?.headerTitle || resume?.meta?.roleTitle, 'Missing resume.meta.roleTitle');
  const experience = renderExperience(resume?.sections?.experience?.jobs);
  const projects = renderProjects(resume?.sections?.projects?.items);

  const replacements = {
    ROLE_TITLE: escapeLatex(roleTitle),
    SUMMARY_TEXT: renderInlineStrongLatex(resume?.sections?.summary?.text || ''),
    EXPERIENCE: experience,
    PROJECTS: projects,
  };

  let tex = template;
  for (const [key, value] of Object.entries(replacements)) {
    tex = tex.replaceAll(`[[${key}]]`, String(value ?? ''));
  }

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, tex, 'utf-8');
  return outputPath;
}

async function main() {
  const args = process.argv.slice(2);
  const resumePath = resolve(projectRoot, getArg(args, '--resume') || 'build/resume.json');
  if (getArg(args, '--template')) {
    throw new Error(`--template is not supported. LaTeX template is locked to ${lockedTemplatePath}`);
  }
  const outputPath = resolve(projectRoot, getArg(args, '--out') || 'build/resume.tex');
  const out = await renderLatex({ resumePath, outputPath });
  console.log(out);
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(`render-latex error: ${err.message}`);
    process.exit(1);
  });
}
