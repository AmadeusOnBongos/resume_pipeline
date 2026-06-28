#!/usr/bin/env node

import { readFile, writeFile, mkdir, access, stat } from 'fs/promises';
import { resolve, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import { slugify } from './lib/slugify.mjs';
import { renderHtml } from './render-html.mjs';
import { renderCoverLetterHtml } from './render-cover-letter-html.mjs';
import { computeKeywordCoverage } from './keyword-coverage.mjs';
import { generatePdf } from './generate-pdf.mjs';
import { validateCoverLetter } from './validate-cover-letter.mjs';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

function hasFlag(args, name) {
  return args.includes(name);
}

function getArg(args, name) {
  const idx = args.indexOf(name);
  if (idx === -1) return null;
  return args[idx + 1] ?? null;
}

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

function todayISO() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

async function loadProfile(profilePath) {
  const raw = await readFile(profilePath, 'utf-8');
  return yaml.load(raw) || {};
}

async function writeAgentTask({ jdText, cvText, articleDigestText, profile, rawProfileYml, schemaText, sharedPrompt, pdfPrompt, company, role }) {
  const outPath = resolve(projectRoot, 'build', 'agent-task.md');
  await mkdir(dirname(outPath), { recursive: true });

  const candidateName = profile?.candidate?.full_name || 'Candidate';
  const exitStory = profile?.narrative?.exit_story || '';

  const content = [
    '# Resume JSON Task (output-only)',
    '',
    'You are generating a tailored resume as JSON only.',
    '',
    '## System prompts (follow these)',
    '### shared.md',
    '```md',
    sharedPrompt.trim(),
    '```',
    '',
    '### pdf.md',
    '```md',
    pdfPrompt.trim(),
    '```',
    '',
    '## Output requirements (STRICT)',
    '- Output only valid JSON (no Markdown fences, no commentary).',
    '- Save it to: `build/resume.json`',
    '- It must validate against the JSON Schema below.',
    '',
    '## Hard rules (STRICT)',
    '- Never invent experience, skills, companies, dates, titles, metrics, education, or certifications.',
    '- Only rephrase and reorder existing truth from the inputs.',
    '- Use JD vocabulary to rephrase existing truth (ethical keyword injection).',
    '',
    '## Context',
    `- Candidate: ${candidateName}`,
    `- Target company: ${company}`,
    `- Target role: ${role}`,
    exitStory ? `- Exit story: ${exitStory}` : null,
    '',
    '## Required fields (STRICT)',
    `- Set \`meta.companyName\` exactly to: ${company}`,
    `- Set \`meta.roleTitle\` exactly to: ${role}`,
    '',
    '## Inputs',
    '### Profile (truth source for identity + exit story)',
    '```yml',
    rawProfileYml.trim(),
    '```',
    '',
    '### Job Description (JD)',
    '```text',
    jdText.trim(),
    '```',
    '',
    '### CV (truth source)',
    '```md',
    cvText.trim(),
    '```',
    '',

    articleDigestText ? '### Article / project digest (preferred metrics, if present)' : null,
    articleDigestText ? '```md' : null,
    articleDigestText ? articleDigestText.trim() : null,
    articleDigestText ? '```' : null,
    '',
    '## Tailoring steps',
    '1) Extract 15-20 JD keywords/phrases (store in meta.keywords).',
    '2) Detect JD language -> meta.jdLanguage (en default).',
    '3) Choose meta.paperFormat: US/Canada roles -> letter, otherwise 4.',
    '4) Detect role type from JD keywords and match raming_rules in user/profile.yml -> set meta.archetype.',
    '5) Rewrite summary: keyword-dense + include the exit narrative bridge.',
    '6) Select top 3-4 relevant projects.',
    '7) Select and reorder experience bullets by JD relevance; keep role-appropriate bullet counts; do not fabricate; preserve metrics.',
    '',
   '## JSON Schema (must validate)',
    '```json',
    schemaText.trim(),
    '```',
    '',
    '## Final reminder',
    'Output JSON only.',
  ].filter(Boolean).join('\n');

  await writeFile(outPath, content, 'utf-8');
  return outPath;
}

async function writeCoverLetterTask({ jdText, cvText, rawProfileYml, sharedPrompt, coverLetterPrompt, company, role, companyNotesText }) {
  const outPath = resolve(projectRoot, 'build', 'cover-letter-task.md');
  await mkdir(dirname(outPath), { recursive: true });

  const companySlug = slugify(company || 'company');
  const roleSlug = slugify(role || 'role');
  const coverLetterOut = resolve(projectRoot, 'build', `cover-letter-${companySlug}-${roleSlug}.txt`);

  const content = [
    '# Cover Letter Task (output-only)',
    '',
    'You are generating a tailored cover letter as plain text only.',
    '',
    '## System prompts (follow these)',
    '### shared.md',
    '```md',
    sharedPrompt.trim(),
    '```',
    '',
    '### cover-letter.md',
    '```md',
    coverLetterPrompt.trim(),
    '```',
    '',
    '## Context',
    `- Target company: ${company}`,
    `- Target role: ${role}`,
    '',
    '## Inputs',
    '### Job Description (JD)',
    '```text',
    jdText.trim(),
    '```',
    '',
    companyNotesText ? '### Company notes (user-provided research notes)' : null,
    companyNotesText ? '```md' : null,
    companyNotesText ? companyNotesText.trim() : null,
    companyNotesText ? '```' : null,
    '',
    '### Profile (identity + location)',
    '```yml',
    rawProfileYml.trim(),
    '```',
    '',
    '### CV (truth source)',
    '```md',
    cvText.trim(),
    '```',
    '',
    '## Output reminder',
    '- Output only the cover letter text.',
    `- Save it to: \`${coverLetterOut}\``,
  ].filter(Boolean).join('\n');

  await writeFile(outPath, content, 'utf-8');
  return outPath;
}

async function validateResumeJson(resume, schemaPath) {
  // Minimal, dependency-free validator that enforces the same constraints as schemas/resume.schema.json.
  // (The schema file is still the authoritative contract for agents and external validators.)
  const errors = [];
  const err = (path, msg) => errors.push(`${path}: ${msg}`);

  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const isStr = (v) => typeof v === 'string';
  const isArr = Array.isArray;

  if (!isObj(resume)) err('/', 'must be an object');

  const meta = resume?.meta;
  if (!isObj(meta)) err('/meta', 'must be an object');
  else {
    for (const k of ['companyName', 'roleTitle', 'jdLanguage', 'archetype', 'paperFormat']) {
      if (!isStr(meta[k]) || meta[k].trim() === '') err(`/meta/${k}`, 'must be a non-empty string');
    }
    if (meta.paperFormat !== 'a4' && meta.paperFormat !== 'letter') err('/meta/paperFormat', 'must be "a4" or "letter"');
    if (!isArr(meta.keywords)) err('/meta/keywords', 'must be an array');
    else {
      if (meta.keywords.length < 15 || meta.keywords.length > 20) err('/meta/keywords', 'must have 15â€“20 items');
      const seen = new Set();
      meta.keywords.forEach((kw, i) => {
        if (!isStr(kw) || kw.trim().length < 2) err(`/meta/keywords/${i}`, 'must be a string length >= 2');
        const key = String(kw).toLowerCase().trim();
        if (seen.has(key)) err(`/meta/keywords/${i}`, 'must be unique (case-insensitive)');
        seen.add(key);
      });
    }
  }

  const header = resume?.header;
  if (!isObj(header)) err('/header', 'must be an object');
  else {
    for (const k of ['name', 'email', 'location']) {
      if (!isStr(header[k]) || header[k].trim() === '') err(`/header/${k}`, 'must be a non-empty string');
    }
    if (header.phone != null && !isStr(header.phone)) err('/header/phone', 'must be a string');
    if (!isObj(header.links)) err('/header/links', 'must be an object');
  }

  const sections = resume?.sections;
  if (!isObj(sections)) err('/sections', 'must be an object');
  else {
    if (!isObj(sections.summary) || !isStr(sections.summary.text) || sections.summary.text.trim() === '') {
      err('/sections/summary/text', 'must be a non-empty string');
    }

    const jobs = sections.experience?.jobs;
    if (!isArr(jobs) || jobs.length < 1) err('/sections/experience/jobs', 'must be a non-empty array');
    else {
      jobs.forEach((job, j) => {
        if (!isObj(job)) return err(`/sections/experience/jobs/${j}`, 'must be an object');
        for (const k of ['company', 'role', 'start', 'end']) {
          if (!isStr(job[k]) || job[k].trim() === '') err(`/sections/experience/jobs/${j}/${k}`, 'must be a non-empty string');
        }
        if (job.location != null && !isStr(job.location)) err(`/sections/experience/jobs/${j}/location`, 'must be a string');
        if (!isArr(job.bullets) || job.bullets.length < 1) err(`/sections/experience/jobs/${j}/bullets`, 'must be a non-empty array');
        else if (job.bullets.length > 12) err(`/sections/experience/jobs/${j}/bullets`, 'must have <= 12 items');
        else {
          job.bullets.forEach((b, i) => {
            if (!isStr(b) || b.trim().length < 60) err(`/sections/experience/jobs/${j}/bullets/${i}`, 'must be a string length >= 60');
          });
        }
      });
    }

    const projects = sections.projects?.items;
    if (!isArr(projects) || projects.length < 1 || projects.length > 4) err('/sections/projects/items', 'must be an array with 1â€“4 items');
    else {
      projects.forEach((p, i) => {
        if (!isObj(p)) return err(`/sections/projects/items/${i}`, 'must be an object');
        if (!isStr(p.name) || p.name.trim() === '') err(`/sections/projects/items/${i}/name`, 'must be a non-empty string');
        if (p.badge != null && !isStr(p.badge)) err(`/sections/projects/items/${i}/badge`, 'must be a string');
        if (p.techStackLine != null && !isStr(p.techStackLine)) err(`/sections/projects/items/${i}/techStackLine`, 'must be a string');
        if (!isArr(p.descriptionBullets) || p.descriptionBullets.length < 1) err(`/sections/projects/items/${i}/descriptionBullets`, 'must be a non-empty array');
      });
    }

    const edu = sections.education?.items;
    if (!isArr(edu) || edu.length < 1) err('/sections/education/items', 'must be a non-empty array');
    else {
      edu.forEach((e, i) => {
        if (!isObj(e)) return err(`/sections/education/items/${i}`, 'must be an object');
        if (!isStr(e.title) || e.title.trim() === '') err(`/sections/education/items/${i}/title`, 'must be a non-empty string');
        if (!isStr(e.org) || e.org.trim() === '') err(`/sections/education/items/${i}/org`, 'must be a non-empty string');
      });
    }

    const certs = sections.certifications?.items;
    if (!isArr(certs)) err('/sections/certifications/items', 'must be an array');
    else {
      certs.forEach((c, i) => {
        if (!isObj(c)) return err(`/sections/certifications/items/${i}`, 'must be an object');
        if (!isStr(c.title) || c.title.trim() === '') err(`/sections/certifications/items/${i}/title`, 'must be a non-empty string');
      });
    }

    const skills = sections.skills?.lines;
    if (!isArr(skills) || skills.length < 1 || skills.length > 12) err('/sections/skills/lines', 'must be an array with 1â€“12 items');
  }

  if (errors.length) {
    const schemaHint = `See schema: ${schemaPath}`;
    throw new Error(`resume.json validation failed:\n${errors.join('\n')}\n${schemaHint}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const isContinue = hasFlag(args, '--continue');
  const forceCoverLetter = hasFlag(args, '--cover-letter');
  const skipCoverLetterPrompt = hasFlag(args, '--skip-cover-letter');

  const jdPath = resolve(projectRoot, getArg(args, '--jd') || 'build/jd.txt');
  const userCvPath = resolve(projectRoot, 'user', 'cv.md');
  const userProfilePath = resolve(projectRoot, 'user', 'profile.yml');
  const userDigestPath = resolve(projectRoot, 'user', 'article-digest.md');
  const schemaPath = resolve(projectRoot, 'schemas', 'resume.schema.json');
  const companyNotesPath = resolve(projectRoot, 'build', 'company-notes.md');

  const resumeJsonPath = resolve(projectRoot, 'build', 'resume.json');
  const resumeHtmlPath = resolve(projectRoot, 'build', 'resume.html');
  const keywordsPath = resolve(projectRoot, 'build', 'keywords.json');
  const reportPath = resolve(projectRoot, 'build', 'report.json');

  const company = getArg(args, '--company');
  const role = getArg(args, '--role');
  const formatOverride = getArg(args, '--format'); // a4|letter
  const skipPdf = hasFlag(args, '--skip-pdf');

  if (!isContinue) {
    if (!company || !role) throw new Error('Missing required args: --company "..." --role "..."');

    for (const p of [jdPath, userCvPath, userProfilePath, schemaPath]) {
      if (!(await exists(p))) {
        const hint = basename(p).startsWith('cv') || basename(p).startsWith('profile')
          ? 'Create it (or copy from an example in user/) and retry.'
          : 'Missing required file.';
        throw new Error(`Required file not found: ${p}\n${hint}`);
      }
    }

    const sharedPromptPath = resolve(projectRoot, 'prompts', 'shared.md');
    const pdfPromptPath = resolve(projectRoot, 'prompts', 'pdf.md');
    const coverLetterPromptPath = resolve(projectRoot, 'prompts', 'cover-letter.md');
    for (const p of [sharedPromptPath, pdfPromptPath, coverLetterPromptPath]) {
      if (!(await exists(p))) throw new Error(`Required prompt file not found: ${p}`);
    }

    const [jdText, cvText, schemaText] = await Promise.all([
      readFile(jdPath, 'utf-8'),
      readFile(userCvPath, 'utf-8'),
      readFile(schemaPath, 'utf-8')
    ]);
    const articleDigestText = (await exists(userDigestPath)) ? await readFile(userDigestPath, 'utf-8') : null;
    const rawProfileYml = await readFile(userProfilePath, 'utf-8');
    const profile = yaml.load(rawProfileYml) || {};
    const [sharedPrompt, pdfPrompt, coverLetterPrompt] = await Promise.all([
      readFile(sharedPromptPath, 'utf-8'),
      readFile(pdfPromptPath, 'utf-8'),
      readFile(coverLetterPromptPath, 'utf-8')
    ]);

    const taskPath = await writeAgentTask({
      jdText,
      cvText,
      articleDigestText,
      profile,
      rawProfileYml,
      schemaText,
      sharedPrompt,
      pdfPrompt,
      company,
      role
    });

    const companyNotesText = (await exists(companyNotesPath)) ? await readFile(companyNotesPath, 'utf-8') : null;
    await writeCoverLetterTask({
      jdText,
      cvText,
      rawProfileYml,
      sharedPrompt,
      coverLetterPrompt,
      company,
      role,
      companyNotesText
    });
    console.log(taskPath);
    return;
  }

  if (!(await exists(resumeJsonPath))) {
    throw new Error(`Missing ${resumeJsonPath}. Generate it using build/agent-task.md first.`);
  }

  const resumeRaw = await readFile(resumeJsonPath, 'utf-8');
  const resume = JSON.parse(resumeRaw.replace(/^\uFEFF/, ''));
  await validateResumeJson(resume, schemaPath);

  if (formatOverride === 'a4' || formatOverride === 'letter') {
    resume.meta.paperFormat = formatOverride;
  }

  await mkdir(resolve(projectRoot, 'build'), { recursive: true });
  await mkdir(resolve(projectRoot, 'output'), { recursive: true });

  await writeFile(keywordsPath, JSON.stringify({ keywords: resume?.meta?.keywords || [] }, null, 2), 'utf-8');

  await renderHtml({
    resumePath: resumeJsonPath,
    outputPath: resumeHtmlPath,
    profilePath: userProfilePath
  });

  const coverage = await computeKeywordCoverage({ resumePath: resumeJsonPath, keywordsPath });

  const profile = await loadProfile(userProfilePath);
  const candidateSlug = slugify(profile?.candidate?.full_name || 'candidate');
  const companySlug = slugify(resume?.meta?.companyName || 'company');
  const roleSlug = slugify(resume?.meta?.roleTitle || 'role');
  const date = todayISO();
  const pdfOut = resolve(projectRoot, 'output', `cv-${candidateSlug}-${companySlug}-${roleSlug}-${date}.pdf`);
  const coverLetterTxtPath2 = resolve(projectRoot, 'build', `cover-letter-${companySlug}-${roleSlug}.txt`);
  const coverLetterHtmlPath2 = resolve(projectRoot, 'build', `cover-letter-${companySlug}-${roleSlug}.html`);

  if (!skipPdf) {
    const fmt = resume?.meta?.paperFormat || 'a4';
    await generatePdf({ inputPath: resumeHtmlPath, outputPath: pdfOut, format: fmt });
  }

  const htmlStats = await stat(resumeHtmlPath);
  const report = {
    paperFormat: resume?.meta?.paperFormat || 'a4',
    keywordCoveragePct: coverage.coveragePct,
    keywordTotal: coverage.total,
    keywordMissing: coverage.missing?.length || 0,
    keywordInjected: coverage.injected?.length || 0,
    keywordInjectedList: coverage.injected || [],
    resumeHtml: { path: resumeHtmlPath, bytes: htmlStats.size },
    pdf: skipPdf ? null : { path: pdfOut }
  };
  await writeFile(reportPath, JSON.stringify(report, null, 2), 'utf-8');

  const outputJson = {
    resumeJson: resumeJsonPath,
    resumeHtml: resumeHtmlPath,
    keywords: keywordsPath,
    report: reportPath,
    pdf: skipPdf ? null : pdfOut,
    keywordCoveragePct: coverage.coveragePct,
    keywordInjected: coverage.injected?.length || 0
  };

  const shouldPrompt = !skipCoverLetterPrompt && !forceCoverLetter && input.isTTY && output.isTTY;
  const wantCoverLetter = forceCoverLetter || (shouldPrompt ? await (async () => {
    const rl = readline.createInterface({ input, output });
    try {
      const ans = await rl.question('Generate a cover letter too? (y/N) ');
      return String(ans || '').trim().toLowerCase().startsWith('y');
    } finally {
      rl.close();
    }
  })() : false);

  if (wantCoverLetter) {
    if (!(await exists(coverLetterTxtPath2))) {
      const taskPath = resolve(projectRoot, 'build', 'cover-letter-task.md');
      outputJson.coverLetter = {
        status: 'missing',
        task: taskPath,
        requiredOutput: coverLetterTxtPath2,
      };
      console.error(`cover-letter: requested but missing. Generate it via ${taskPath} -> ${coverLetterTxtPath2}`);
    } else {
      const res = await validateCoverLetter({ path: coverLetterTxtPath2 });
      if (!res.ok) {
        throw new Error(`Cover letter invalid (${res.words} words): ${res.errors.join('; ')}`);
      }

      const fmt = resume?.meta?.paperFormat || 'a4';
      await renderCoverLetterHtml({
        coverLetterPath: coverLetterTxtPath2,
        outputPath: coverLetterHtmlPath2,
        paperFormat: fmt,
        profilePath: userProfilePath,
        resumePath: resumeJsonPath,
      });

      const clOut = resolve(projectRoot, 'output', `cl-${candidateSlug}-${companySlug}-${roleSlug}-${date}.pdf`);
      if (!skipPdf) {
        await generatePdf({ inputPath: coverLetterHtmlPath2, outputPath: clOut, format: fmt });
      }

      outputJson.coverLetter = {
        words: res.words,
        txt: coverLetterTxtPath2,
        html: coverLetterHtmlPath2,
        pdf: skipPdf ? null : clOut,
      };
    }
  }

  console.log(JSON.stringify(outputJson, null, 2));
}

main().catch((err) => {
  console.error(`run error: ${err.message}`);
  process.exit(1);
});

