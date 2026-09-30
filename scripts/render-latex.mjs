#!/usr/bin/env node

import { readFile, writeFile, mkdir } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { getCanonicalSummary, loadProfile } from './lib/summary.mjs';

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

function renderSkills(compact) {
  const rows = [
    'Programming Languages', 'Python, JavaScript, TypeScript, Java, C++, R',
    'Machine Learning \\& AI', 'PyTorch, TensorFlow, scikit-learn, NumPy, Pandas, Deep Learning, Computer Vision, Reinforcement Learning, Representation Learning, Structural Causal Models',
    'Reinforcement Learning', 'Gymnasium, Stable-Baselines3, MiniGrid, Monte Carlo Tree Search, Self-Play Learning, Environment Design',
    'Foundation Models \\& GenAI', 'Vision-Language Models (VLMs), Transformer Architectures, Large Language Models (LLMs), Prompt Engineering, Retrieval-Augmented Generation (RAG)',
    'Software Engineering', 'Git, Linux, Docker, Software Architecture, Testing, Code Refactoring, AI-assisted development (Claude, OpenCode, GitHub Copilot)',
    'Web Technologies', 'React, Next.js, Django, Node.js, SQL, HTML, CSS',
  ];
  const lines = ['\\section*{Skills}', '', compact
    ? '\\renewcommand{\\arraystretch}{1.25}'
    : '\\renewcommand{\\arraystretch}{2}', '', '\\begin{tabularx}{\\textwidth}{>{\\raggedright\\arraybackslash\\bfseries}p{3.2cm} X}'];
  rows.forEach((cell, i) => {
    if (i % 2 === 0) {
      if (i % 4 === 0) lines.push('\\rowcolor{lightgray}');
      lines.push(cell + ' &');
    } else {
      lines.push(cell + ' \\\\');
    }
  });
  lines.push('\\end{tabularx}');
  return lines.join('\n');
}

function renderPublications(publications) {
  const entries = asArray(publications?.entries)
    .map((entry) => {
      const title = escapeLatex(entry.title || '');
      const status = entry.status ? ` \\textit{(${escapeLatex(entry.status)})}` : '';
      const titleLine = entry.url
        ? `\\noindent \\href{${escapeLatex(entry.url)}}{\\textbf{${title}}}${status}`
        : `\\noindent \\textbf{${title}}${status}`;
      const bullets = asArray(entry.bullets)
        .map((b) => `\\item ${renderInlineStrongLatex(b)}`)
        .join('\n');
      return [
        titleLine,
        '',
        '\\begin{itemize}',
        bullets,
        '\\end{itemize}',
        '',
        '\\vspace{0.2cm}',
      ].join('\n');
    })
    .join('\n');
  if (!entries) return '';
  return [
    '\\section*{Publications}',
    '',
    entries,
  ].join('\n');
}

export async function renderLatex({
  resumePath = resolve(projectRoot, 'build', 'resume.json'),
  templatePath = lockedTemplatePath,
  outputPath = resolve(projectRoot, 'build', 'resume.tex'),
  profilePath = resolve(projectRoot, 'user/profile.yml'),
} = {}) {
  if (resolve(templatePath) !== lockedTemplatePath) {
    throw new Error(`LaTeX template is locked to ${lockedTemplatePath}`);
  }

  const resumeRaw = await readFile(resumePath, 'utf-8');
  const resume = JSON.parse(resumeRaw.replace(/^\uFEFF/, ''));
  const template = await readFile(templatePath, 'utf-8');

  // The summary is engine-owned: render the canonical text for this headerTitle so a stale
  // or hand-edited build/resume.json can never reach the PDF.
  const summaryProfile = await loadProfile(profilePath);
  const canonical = getCanonicalSummary(summaryProfile, resume?.meta?.headerTitle || resume?.meta?.roleTitle);
  const summaryText = canonical.text || resume?.sections?.summary?.text || '';

  const roleTitle = must(resume?.meta?.headerTitle || resume?.meta?.roleTitle, 'Missing resume.meta.roleTitle');
  const experience = renderExperience(resume?.sections?.experience?.jobs);
  const projects = renderProjects(resume?.sections?.projects?.items);
  const publications = renderPublications(resume?.sections?.publications);
  const skills = renderSkills(Boolean(resume?.meta?.compactSkills));
  const furtherQualifications = resume?.meta?.hideFurtherQualifications
    ? ''
    : [
        '\\section*{Further Qualifications}',
        '',
        '\\noindent \\textbf{Languages}',
        '\\vspace{0.2cm}',
        '\\begin{itemize}',
        '    \\item English: Fluent/Native, C2 (IELTS)',
        '    \\item German: A2',
        '\\end{itemize}',
      ].join('\n');

  const replacements = {
    ROLE_TITLE: escapeLatex(roleTitle),
    SUMMARY_TEXT: renderInlineStrongLatex(summaryText),
    EXPERIENCE: experience,
    PROJECTS: projects,
    PUBLICATIONS: publications,
    SKILLS: skills,
    FURTHER_QUALIFICATIONS: furtherQualifications,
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
  const profilePath = resolve(projectRoot, getArg(args, '--profile') || 'user/profile.yml');
  const out = await renderLatex({ resumePath, outputPath, profilePath });
  console.log(out);
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(`render-latex error: ${err.message}`);
    process.exit(1);
  });
}
