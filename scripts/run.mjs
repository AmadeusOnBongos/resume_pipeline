#!/usr/bin/env node

import { readFile, writeFile, mkdir, access, stat, copyFile } from 'fs/promises';
import { resolve, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import { slugify } from './lib/slugify.mjs';
import { renderLatex } from './render-latex.mjs';
import { compilePdf } from './compile-pdf.mjs';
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

async function readJsonStore(path) {
  try {
    return JSON.parse(await readFile(path, 'utf-8'));
  } catch {
    return [];
  }
}

async function copyIfExists(src, dest) {
  if (!src || !(await exists(src))) return null;
  await mkdir(dirname(dest), { recursive: true });
  await copyFile(src, dest);
  return dest;
}

async function archiveApplication({
  company,
  role,
  companySlug,
  roleSlug,
  date,
  jobUrl,
  notes,
  paperFormat,
  coveragePct,
  injected,
  resumeJsonPath,
  jdPath,
  reportPath,
  pdfOut,
  coverLetterTxtPath,
  coverLetterPdfOut
}) {
  const archiveRoot = resolve(projectRoot, 'archive');
  await mkdir(archiveRoot, { recursive: true });
  const storePath = resolve(archiveRoot, 'applications.json');
  const store = await readJsonStore(storePath);

  const baseId = `${companySlug}-${roleSlug}-${date}`;
  let id = baseId;
  let dir = baseId;
  const upsert = store.some((r) => r.id === id);
  if (!upsert) {
    let suffix = 1;
    while (await exists(resolve(archiveRoot, dir)) || store.some((r) => r.id === id)) {
      suffix += 1;
      id = `${baseId}-${suffix}`;
      dir = id;
    }
  }

  const rel = (p) => (p ? `${dir}/${basename(p)}` : null);

  const jdOut = await copyIfExists(jdPath, resolve(archiveRoot, dir, 'jd.txt'));
  const resumeJsonOut = await copyIfExists(resumeJsonPath, resolve(archiveRoot, dir, 'resume.json'));
  const reportOut = await copyIfExists(reportPath, resolve(archiveRoot, dir, 'report.json'));
  const resumePdfOut = await copyIfExists(pdfOut, resolve(archiveRoot, dir, 'resume.pdf'));
  const coverLetterTxtOut = await copyIfExists(coverLetterTxtPath, resolve(archiveRoot, dir, 'cover-letter.txt'));
  const coverLetterPdfOut2 = await copyIfExists(coverLetterPdfOut, resolve(archiveRoot, dir, 'cover-letter.pdf'));

  const record = {
    id,
    company,
    role,
    jobUrl: jobUrl || '',
    dateApplied: date,
    dateGenerated: date,
    paperFormat,
    keywordCoveragePct: coveragePct,
    keywordInjected: injected,
    files: {
      jd: rel(jdOut),
      resumeJson: rel(resumeJsonOut),
      resumePdf: rel(resumePdfOut),
      coverLetterTxt: rel(coverLetterTxtOut),
      coverLetterPdf: rel(coverLetterPdfOut2),
      report: rel(reportOut)
    },
    notes: notes || ''
  };

  const idx = store.findIndex((r) => r.id === id);
  if (idx >= 0) store[idx] = record;
  else store.push(record);
  await writeFile(storePath, JSON.stringify(store, null, 2) + '\n', 'utf-8');

  return { id, dir, store: storePath, record };
}

async function writeAgentTask({ jdText, cvText, articleDigestText, profile, rawProfileYml, schemaText, sharedPrompt, pdfPrompt, company, role }) {
  const outPath = resolve(projectRoot, 'build', 'agent-task.md');
  await mkdir(dirname(outPath), { recursive: true });

  const candidateName = profile?.candidate?.full_name || 'Candidate';
  const exitStory = profile?.narrative?.exit_story || '';
  const studentExitStory = profile?.narrative?.student_exit_story || '';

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
    studentExitStory ? `- Student exit story (for internship / working-student applications use this INSTEAD of the Exit story): ${studentExitStory}` : null,
    '',
    '## Required fields (STRICT)',
    `- Set \`meta.companyName\` exactly to: ${company}`,
    `- Set \`meta.roleTitle\` exactly to: ${role}`,
    '- Set `meta.headerTitle` to the title from `preferences.title_options` in user/profile.yml that best fits the role type (match via framing_rules / archetype). Do NOT copy the applied-for job title verbatim unless it is generic (e.g. Software Engineer, Full-Stack Engineer).',
    '- Wrap short high-signal phrases per section in `**...**` directly in the resume text (summary: at least 3, each experience job: at least 2 across bullets, each project: at least 2 across bullets or tech stack line). Bold only small fragments (2-5 words) that carry the strongest signal for this role (e.g. `**RAG pipeline**`, `**PyTorch**`). Never wrap whole sentences. Do NOT set `meta.boldKeywords`.',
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
    '3) Choose meta.paperFormat: US/Canada roles -> letter, otherwise 4.',
    '4) Detect role type from JD keywords and match framing_rules in user/profile.yml -> set meta.archetype. If the JD is an internship or working-student role, the student framing rule (first entry) takes precedence.',
    '5) Rewrite summary: 3-4 sentences, ~450-600 characters, must fit within 6 printed lines. Keyword-dense + include the exit narrative bridge (for internship/working-student JDs use the Student exit story instead). STRICT voice: implied-first/third person, never "I"/"my"; present tense for current work, past only within the historical clause; one consistent voice.',
    '6) Select 2-4 projects most relevant to the JD (at least 2).',
    '7) Select and reorder experience bullets by JD relevance; keep role-appropriate bullet counts; do not fabricate; preserve metrics.',
    '8) Verify claims: every technology/domain/tool claim must trace to user/cv.md. Never write anything from truth_constraints.do_not_claim in user/profile.yml, even if it lowers keyword coverage.',
    '9) Set meta.headerTitle from preferences.title_options (best fit for the role type; do not copy the job title verbatim unless generic) and mark bold phrases with `**...**` markers (see pdf.md step 10).',
    '',
    '## Static sections (do NOT generate)',
    'Header (name/contact), Education, Skills, and Further Qualifications are hardcoded in the LaTeX template.',
    'Only generate: meta, sections.summary, sections.experience, sections.projects.',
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

  const boldMarkerProblems = (str) => {
    const problems = [];
    const tokens = String(str ?? '').split('**');
    if (tokens.length % 2 === 0) problems.push("unbalanced '**' markers");
    const contents = tokens.filter((_, i) => i % 2 === 1);
    if (contents.some((c) => c.trim() === '')) problems.push("empty '**' markers are not allowed");
    return problems;
  };
  const countBoldPairs = (str) => {
    const tokens = String(str ?? '').split('**');
    if (tokens.length % 2 === 0) return 0;
    let n = 0;
    for (let i = 1; i < tokens.length; i += 2) if (tokens[i].trim() !== '') n += 1;
    return n;
  };

  if (!isObj(resume)) err('/', 'must be an object');

  const meta = resume?.meta;
  if (!isObj(meta)) err('/meta', 'must be an object');
  else {
    for (const k of ['companyName', 'roleTitle', 'jdLanguage', 'archetype', 'paperFormat']) {
      if (!isStr(meta[k]) || meta[k].trim() === '') err(`/meta/${k}`, 'must be a non-empty string');
    }
    if (meta.headerTitle != null && (!isStr(meta.headerTitle) || meta.headerTitle.trim() === '')) {
      err('/meta/headerTitle', 'if present, must be a non-empty string');
    }
    if (meta.paperFormat !== 'a4' && meta.paperFormat !== 'letter') err('/meta/paperFormat', 'must be "a4" or "letter"');
    if (!isArr(meta.keywords)) err('/meta/keywords', 'must be an array');
    else {
      if (meta.keywords.length < 15 || meta.keywords.length > 20) err('/meta/keywords', 'must have 15-20 items');
      const seen = new Set();
      meta.keywords.forEach((kw, i) => {
        if (!isStr(kw) || kw.trim().length < 2) err(`/meta/keywords/${i}`, 'must be a string length >= 2');
        const key = String(kw).toLowerCase().trim();
        if (seen.has(key)) err(`/meta/keywords/${i}`, 'must be unique (case-insensitive)');
        seen.add(key);
      });
    }
    if (meta.boldKeywords != null) {
      err('/meta/boldKeywords', 'no longer supported; mark bold phrases with **...** inside the resume text instead');
    }
  }

  const sections = resume?.sections;
  if (!isObj(sections)) err('/sections', 'must be an object');
  else {
    if (!isObj(sections.summary) || !isStr(sections.summary.text) || sections.summary.text.trim() === '') {
      err('/sections/summary/text', 'must be a non-empty string');
    } else {
      if (sections.summary.text.trim().length > 650) {
        err('/sections/summary/text', 'must be at most 650 characters (~5-6 printed lines)');
      }
      for (const msg of boldMarkerProblems(sections.summary.text)) err('/sections/summary/text', msg);
      const summaryPairs = countBoldPairs(sections.summary.text);
      if (summaryPairs < 3) err('/sections/summary/text', 'must contain at least 3 bold **...** phrases');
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
            else {
              for (const msg of boldMarkerProblems(b)) err(`/sections/experience/jobs/${j}/bullets/${i}`, msg);
            }
          });
        }
        const jobPairs = (job.bullets || []).reduce((acc, b) => acc + countBoldPairs(b), 0);
        if (jobPairs < 2) err(`/sections/experience/jobs/${j}`, 'must contain at least 2 bold **...** phrases across its bullets');
      });
    }

    const projects = sections.projects?.items;
    if (!isArr(projects) || projects.length < 2 || projects.length > 4) err('/sections/projects/items', 'must be an array with 2-4 items');
    else {
      projects.forEach((p, i) => {
        if (!isObj(p)) return err(`/sections/projects/items/${i}`, 'must be an object');
        if (!isStr(p.name) || p.name.trim() === '') err(`/sections/projects/items/${i}/name`, 'must be a non-empty string');
        if (p.badge != null && !isStr(p.badge)) err(`/sections/projects/items/${i}/badge`, 'must be a string');
        if (p.techStackLine != null && !isStr(p.techStackLine)) err(`/sections/projects/items/${i}/techStackLine`, 'must be a string');
        if (!isArr(p.descriptionBullets) || p.descriptionBullets.length < 1) err(`/sections/projects/items/${i}/descriptionBullets`, 'must be a non-empty array');
        else {
          p.descriptionBullets.forEach((b, bi) => {
            if (!isStr(b)) err(`/sections/projects/items/${i}/descriptionBullets/${bi}`, 'must be a string');
            else {
              for (const msg of boldMarkerProblems(b)) err(`/sections/projects/items/${i}/descriptionBullets/${bi}`, msg);
            }
          });
        }
        if (p.techStackLine != null) {
          for (const msg of boldMarkerProblems(p.techStackLine)) err(`/sections/projects/items/${i}/techStackLine`, msg);
        }
        const projectPairs = (p.descriptionBullets || []).reduce((acc, b) => acc + countBoldPairs(b), 0) + countBoldPairs(p.techStackLine);
        if (projectPairs < 2) err(`/sections/projects/items/${i}`, 'must contain at least 2 bold **...** phrases across its bullets or tech stack line');
      });
    }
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
  const quiet = hasFlag(args, '--quiet') || hasFlag(args, '-q');

  const jdPath = resolve(projectRoot, getArg(args, '--jd') || 'build/jd.txt');
  const userCvPath = resolve(projectRoot, 'user', 'cv.md');
  const userProfilePath = resolve(projectRoot, 'user', 'profile.yml');
  const userDigestPath = resolve(projectRoot, 'user', 'article-digest.md');
  const schemaPath = resolve(projectRoot, 'schemas', 'resume.schema.json');
  const companyNotesPath = resolve(projectRoot, 'build', 'company-notes.md');

  const resumeJsonPath = resolve(projectRoot, 'build', 'resume.json');
  const resumeTexPath = resolve(projectRoot, 'build', 'resume.tex');
  const keywordsPath = resolve(projectRoot, 'build', 'keywords.json');
  const reportPath = resolve(projectRoot, 'build', 'report.json');

  const company = getArg(args, '--company');
  const role = getArg(args, '--role');
  const formatOverride = getArg(args, '--format'); // a4|letter
  const skipPdf = hasFlag(args, '--skip-pdf');
  const url = getArg(args, '--url');
  const notes = getArg(args, '--notes');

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

    if (url) {
      await writeFile(resolve(projectRoot, 'build', 'job-url.txt'), `${url.trim()}\n`, 'utf-8');
    }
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

  await renderLatex({
    resumePath: resumeJsonPath,
    outputPath: resumeTexPath,
    profilePath: userProfilePath
  });

  const coverage = await computeKeywordCoverage({ resumePath: resumeJsonPath, keywordsPath });

  const profile = await loadProfile(userProfilePath);

  const titleOptions = profile?.preferences?.title_options;
  if (resume?.meta?.headerTitle && Array.isArray(titleOptions) && titleOptions.length > 0) {
    const chosen = String(resume.meta.headerTitle).trim().toLowerCase();
    if (!titleOptions.some((t) => String(t).trim().toLowerCase() === chosen)) {
      throw new Error(`meta.headerTitle "${resume.meta.headerTitle}" is not in preferences.title_options in ${userProfilePath}`);
    }
  }

  const companySlug = slugify(resume?.meta?.companyName || 'company');
  const roleSlug = slugify(resume?.meta?.roleTitle || 'role');
  const date = todayISO();
  const jobUrlPath = resolve(projectRoot, 'build', 'job-url.txt');
  const jobUrl = url || ((await exists(jobUrlPath)) ? (await readFile(jobUrlPath, 'utf-8')).trim() : '');
  const pdfOut = resolve(projectRoot, 'output', `CV-${companySlug}-${roleSlug}-${date}.pdf`);
  const coverLetterTxtPath2 = resolve(projectRoot, 'build', `cover-letter-${companySlug}-${roleSlug}.txt`);
  const coverLetterHtmlPath2 = resolve(projectRoot, 'build', `cover-letter-${companySlug}-${roleSlug}.html`);

  if (!skipPdf) {
    await compilePdf({ inputPath: resumeTexPath, outputPath: pdfOut });
  }

  const texStats = await stat(resumeTexPath);
  const report = {
    paperFormat: resume?.meta?.paperFormat || 'a4',
    keywordCoveragePct: coverage.coveragePct,
    keywordTotal: coverage.total,
    keywordMissing: coverage.missing?.length || 0,
    keywordInjected: coverage.injected?.length || 0,
    keywordInjectedList: coverage.injected || [],
    resumeTex: { path: resumeTexPath, bytes: texStats.size },
    pdf: skipPdf ? null : { path: pdfOut }
  };
  await writeFile(reportPath, JSON.stringify(report, null, 2), 'utf-8');

  const outputJson = {
    resumeJson: resumeJsonPath,
    resumeTex: resumeTexPath,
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

      const clOut = resolve(projectRoot, 'output', `Cover-Letter-${companySlug}-${roleSlug}-${date}.pdf`);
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

  const archive = await archiveApplication({
    company: resume?.meta?.companyName || '',
    role: resume?.meta?.roleTitle || '',
    companySlug,
    roleSlug,
    date,
    jobUrl,
    notes,
    paperFormat: resume?.meta?.paperFormat || 'a4',
    coveragePct: coverage.coveragePct,
    injected: coverage.injected?.length || 0,
    resumeJsonPath,
    jdPath,
    reportPath,
    pdfOut: skipPdf ? null : pdfOut,
    coverLetterTxtPath: outputJson.coverLetter?.txt ?? null,
    coverLetterPdfOut: skipPdf ? null : (outputJson.coverLetter?.pdf ?? null)
  });
  outputJson.archive = archive;

  if (quiet) {
    const lines = [];
    if (typeof outputJson.pdf === 'string') lines.push(`pdf: ${outputJson.pdf}`);
    const inj = coverage.injected?.length || 0;
    const injList = inj ? `: ${coverage.injected.join(', ')}` : '';
    lines.push(`coverage: ${coverage.coveragePct}% (${coverage.total} keywords, ${inj} injected${injList})`);
    const cl = outputJson.coverLetter;
    if (cl) {
      if (cl.status === 'missing') lines.push(`cover-letter: MISSING -> ${cl.requiredOutput}`);
      else lines.push(`cover-letter: ${cl.words} words -> ${cl.pdf || cl.txt}`);
    }
    if (outputJson.archive?.id) lines.push(`archive: ${outputJson.archive.id}`);
    console.log(lines.join('\n'));
  } else {
    console.log(JSON.stringify(outputJson, null, 2));
  }
}

main().catch((err) => {
  console.error(`run error: ${err.message}`);
  process.exit(1);
});

