#!/usr/bin/env node

import { readFile, writeFile, mkdir, access, stat, copyFile, unlink, readdir } from 'fs/promises';
import { resolve, dirname, basename } from 'path';
import { fileURLToPath } from 'url';
import yaml from 'js-yaml';
import { slugify } from './lib/slugify.mjs';
import { applyCanonicalSummary } from './lib/summary.mjs';
import { renderLatex } from './render-latex.mjs';
import { compilePdf } from './compile-pdf.mjs';
import { renderCoverLetterHtml } from './render-cover-letter-html.mjs';
import { computeKeywordCoverage } from './keyword-coverage.mjs';
import { generatePdf } from './generate-pdf.mjs';
import { validateCoverLetter } from './validate-cover-letter.mjs';
import { validateMotivationLetter } from './validate-motivation-letter.mjs';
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

function matchesConditionalRole(job, rule) {
  const role = String(job?.role || '').trim().toLowerCase();
  const ruleRole = String(rule?.role || '').trim().toLowerCase();
  if (!role || !ruleRole) return false;
  return role === ruleRole || role.includes(ruleRole) || ruleRole.includes(role);
}

function conditionalRoleScore(job, rule, jdText) {
  const jd = String(jdText || '').toLowerCase();
  const keywords = Array.isArray(rule?.include_when_jd_mentions) ? rule.include_when_jd_mentions : [];
  return keywords.reduce((count, keyword) => (
    jd.includes(String(keyword).toLowerCase()) ? count + 1 : count
  ), 0);
}

function findLeastRelevantConditionalJob(resume, conditionalRules, jdText) {
  const jobs = resume?.sections?.experience?.jobs || [];
  let best = null;
  for (let i = 0; i < jobs.length; i += 1) {
    const rule = conditionalRules.find((r) => matchesConditionalRole(jobs[i], r));
    if (!rule) continue;
    const score = conditionalRoleScore(jobs[i], rule, jdText);
    if (best == null || score < best.score || (score === best.score && i > best.index)) {
      best = { index: i, score };
    }
  }
  return best ? best.index : -1;
}

// Enforces the 2-page budget in the required order: conditional roles first,
// then the least relevant project, checking after every drop.
async function fitResumeToPageLimit({
  resume,
  resumeJsonPath,
  resumeTexPath,
  buildPdfPath,
  maxPages,
  profile,
  jdText,
  profilePath,
}) {
  const dropped = { roles: [], projects: [] };
  let pageCount = 0;

  const renderAndCompile = async () => {
    await writeFile(resumeJsonPath, `${JSON.stringify(resume, null, 2)}\n`, 'utf-8');
    await renderLatex({ resumePath: resumeJsonPath, outputPath: resumeTexPath, profilePath });
    const result = await compilePdf({ inputPath: resumeTexPath, outputPath: buildPdfPath });
    pageCount = result.pageCount;
  };

  await renderAndCompile();
  if (pageCount <= maxPages) return { pageCount, dropped };

  const conditionalRules = profile?.preferences?.role_selection?.conditional || [];
  while (pageCount > maxPages) {
    const index = findLeastRelevantConditionalJob(resume, conditionalRules, jdText);
    if (index < 0) break;
    const [job] = resume.sections.experience.jobs.splice(index, 1);
    dropped.roles.push(`${job.role} @ ${job.company}`);
    await renderAndCompile();
  }

  while (pageCount > maxPages && (resume?.sections?.projects?.items?.length || 0) > 2) {
    const project = resume.sections.projects.items.pop();
    dropped.projects.push(project.name);
    await renderAndCompile();
  }

  return { pageCount, dropped };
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

async function removeIfExists(path) {
  if (!path) return;
  try {
    await unlink(path);
  } catch {
    /* nothing to remove */
  }
}

async function removeMatching(dir, predicate) {
  if (!(await exists(dir))) return [];
  const removed = [];
  for (const name of await readdir(dir)) {
    const full = resolve(dir, name);
    if (!predicate(name)) continue;
    try {
      const s = await stat(full);
      if (!s.isFile()) continue;
    } catch {
      continue;
    }
    await removeIfExists(full);
    removed.push(name);
  }
  return removed;
}

// Scratch files a Phase 1 run fully owns and always regenerates. Cleared at the start of
// every non---continue run so nothing from a previous application can be picked up later.
// `build/jd.txt` is deliberately NOT cleared: the skill writes the parsed JD before Phase 1.
// Research notes (company-notes.md / lab-notes.md / motivation-meta.json) are also NOT
// cleared here because skills write them before Phase 1 too — they are cleared by the
// skill's Phase 0 step instead, and archived by archiveApplication.
const PHASE1_OWNED_FILES = [
  'resume.json',
  'resume.tex',
  'resume.html',
  'resume.pdf',
  'report.json',
  'keywords.json',
  'agent-task.md',
  'cover-letter-task.md',
  'motivation-letter-task.md',
  'job-url.txt',
];

async function clearPhase1Scratch(buildDir) {
  for (const name of PHASE1_OWNED_FILES) {
    await removeIfExists(resolve(buildDir, name));
  }
  const letters = await removeMatching(
    buildDir,
    (n) => /^(cover-letter|motivation-letter).*\.(txt|html|pdf)$/.test(n),
  );
  return [...PHASE1_OWNED_FILES, ...letters];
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
  letterTxtPath,
  letterPdfOut,
  letterKind = 'cover-letter',
  companyNotesPath,
  labNotesPath,
  motivationMetaPath,
  jobUrlPath,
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
  const letterTxtOut = await copyIfExists(letterTxtPath, resolve(archiveRoot, dir, `${letterKind}.txt`));
  const letterPdfOut2 = await copyIfExists(letterPdfOut, resolve(archiveRoot, dir, `${letterKind}.pdf`));
  const jobUrlOut = await copyIfExists(jobUrlPath, resolve(archiveRoot, dir, 'job-url.txt'));
  const companyNotesOut = await copyIfExists(companyNotesPath, resolve(archiveRoot, dir, 'company-notes.md'));
  const labNotesOut = await copyIfExists(labNotesPath, resolve(archiveRoot, dir, 'lab-notes.md'));
  const motivationMetaOut = await copyIfExists(motivationMetaPath, resolve(archiveRoot, dir, 'motivation-meta.json'));

  const record = {
    id,
    company,
    role,
    jobUrl: jobUrl || '',
    dateApplied: date,
    dateGenerated: date,
    paperFormat,
    letterKind,
    keywordCoveragePct: coveragePct,
    keywordInjected: injected,
    files: {
      jd: rel(jdOut),
      resumeJson: rel(resumeJsonOut),
      resumePdf: rel(resumePdfOut),
      letterTxt: rel(letterTxtOut),
      letterPdf: rel(letterPdfOut2),
      report: rel(reportOut),
      jobUrlFile: rel(jobUrlOut),
      companyNotes: rel(companyNotesOut),
      labNotes: rel(labNotesOut),
      motivationMeta: rel(motivationMetaOut)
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
    '## Publications vs degree project (STRICT)',
    '- The publications section is OFF by default (`meta.showPublications` defaults false). Omit `sections.publications` unless the user explicitly asks to show publications; never enable `meta.showPublications` merely because the JD asks for a publication list.',
    '- Take every publication fact (title, status, URL, degree project) verbatim from `user/cv.md`. Never restate one from memory or from a previous application.',
    '- CASE A (only when `meta.showPublications` is true and `sections.publications` is included): render each publication PROJECT-LIKE: a `title` (bold; hyperlink it only when `user/cv.md` gives an official URL), an optional italic `status` (verbatim from `user/cv.md` — never invent a venue or policy), and `bullets` on what the paper is about; the LAST bullet must note the degree project it was developed as. DO NOT also list that same project in `sections.projects` (absolute rule).',
    '- CASE B (default, when publications are omitted): the degree project may be listed in `sections.projects`, and its bullets MUST state its status exactly as written in `user/cv.md` (e.g. "manuscript being prepared for publication").',
    '- Never list the same work both as a project and as a publication in one resume.',
    '- Never invent a paper title, co-authors, or venue; if the exact title is unknown, describe the work as bullets only.',
    '',
    '## Length budget (STRICT)',
    '- The rendered CV must fit within 2 A4 pages. The engine enforces this and fails the run if it does not.',
    '- Space-saving order is strict: (1) drop less relevant roles, (2) drop the least relevant project (3 -> 2), (3) only then condense bullets. Check the page count after each drop and stop as soon as the CV fits 2 pages.',
    '- Never drop a core role to save space; only the conditional roles described below may be dropped.',
    '',
    '## Experience vs projects (STRICT)',
    '- Experience bullets describe what the candidate did, what they learned, and what they contributed to the role/project.',
    '- Project bullets describe technical details, challenges faced, and how they were overcome. A project may expand on work hinted at in experience, but it must add technical depth rather than restating experience bullets.',
    '- Projects are ordered most relevant first. Select 2-3; use 3 only when each adds a distinct signal and the CV still fits 2 pages.',
    '- If `sections.publications` is rendered (`meta.showPublications` true), never list the publication\'s source project in `sections.projects` (absolute rule).',
    '- Otherwise, duplicate-looking projects are allowed only if they add technical depth and the CV still fits 2 pages; if the CV exceeds 2 pages, drop the least relevant project.',
    '',
    '## Role selection (STRICT)',
    '- Follow `preferences.role_selection` in user/profile.yml when present.',
    '- Always include the roles listed under `always_include`.',
    '- Include a role listed under `conditional` only when the JD matches its `include_when_jd_mentions` keywords.',
    '- If a role is included, keep its content complete: 5-6 bullets for highly relevant roles, 4 for less relevant roles. Never fabricate a bullet to reach a count; truth constraints win.',
    '- Do not shorten an included role\'s bullets to save space until all other space-saving measures have been tried.',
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
    '- Set `meta.headerTitle` to the title from `preferences.title_options` in user/profile.yml that best fits the role type (match via framing_rules / archetype). Do NOT copy the applied-for job title verbatim unless it is generic (e.g. Software Engineer, Full-Stack Engineer).',
    '- Wrap short high-signal phrases per section in `**...**` directly in the resume text (each experience job: at least 2 across bullets, each project: at least 2 across bullets or tech stack line). Bold only small fragments (2-5 words) that carry the strongest signal for this role (e.g. `**RAG pipeline**`, `**PyTorch**`). Never wrap whole sentences. Do NOT set `meta.boldKeywords`.',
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
    '3) Choose meta.paperFormat: US/Canada roles -> letter, otherwise a4.',
    '4) Detect role type from JD keywords and match framing_rules in user/profile.yml -> set meta.archetype. If the JD is an internship or working-student role, the student framing rule (first entry) takes precedence.',
    '5) Professional summary: DO NOT author it. Copy `sections.summary.text` verbatim from `professional_summaries.summaries` in user/profile.yml, using the key that `professional_summaries.by_header_title` maps your `meta.headerTitle` to. Use it word-for-word, with no `**bold**` markers, no rewording, and no additions. (The engine overwrites the field with the canonical text before rendering, so any other version is discarded.) The printed summary is off by default (meta.showSummary defaults false); leave it off unless asked.',
    '6) Select 2-3 projects most relevant to the JD, ordered most relevant first. Default to 2; use 3 only when each adds a distinct signal and the CV still fits 2 pages.',
    '7) Select roles and reorder experience bullets by JD relevance using `preferences.role_selection`; keep 5-6 bullets for highly relevant roles and 4 for less relevant roles; do not fabricate; preserve metrics.',
    '8) Verify claims: every technology/domain/tool claim must trace to user/cv.md. Never write anything from truth_constraints.do_not_claim in user/profile.yml, even if it lowers keyword coverage.',
    '9) Set meta.headerTitle from preferences.title_options (best fit for the role type; do not copy the job title verbatim unless generic) and mark bold phrases with `**...**` markers (see pdf.md step 10).',
    '',
    '## Static sections (do NOT generate)',
    'Header (name/contact), Education, and Skills are hardcoded in the LaTeX template.',
    'Only generate: meta, sections.summary, sections.experience, sections.projects, and (only when the user explicitly asks, see Publications vs thesis project rule) sections.publications. The summary is stored but not rendered unless meta.showSummary is true; publications are stored but not rendered unless meta.showPublications is true.',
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

async function writeLetterTask({
  jdText,
  cvText,
  rawProfileYml,
  sharedPrompt,
  letterPrompt,
  company,
  role,
  companyNotesText,
  labNotesText,
  metaText,
  letterBase = 'cover-letter',
  title = 'Cover Letter'
}) {
  const outPath = resolve(projectRoot, 'build', `${letterBase}-task.md`);
  await mkdir(dirname(outPath), { recursive: true });

  const companySlug = slugify(company || 'company');
  const roleSlug = slugify(role || 'role');
  const letterOut = resolve(projectRoot, 'build', `${letterBase}-${companySlug}-${roleSlug}.txt`);

  const content = [
    `# ${title} Task (output-only)`,
    '',
    `You are generating a tailored ${title.toLowerCase()} as plain text only.`,
    '',
    '## System prompts (follow these)',
    '### shared.md',
    '```md',
    sharedPrompt.trim(),
    '```',
    '',
    `### ${letterBase}.md`,
    '```md',
    letterPrompt.trim(),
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
    labNotesText ? '### Lab / research group notes (research notes on the group, PI, and key papers)' : null,
    labNotesText ? '```md' : null,
    labNotesText ? labNotesText.trim() : null,
    labNotesText ? '```' : null,
    '',
    metaText ? '### Application meta (recipient, subject/reference, validation bounds)' : null,
    metaText ? '```json' : null,
    metaText ? metaText.trim() : null,
    metaText ? '```' : null,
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
    '- Output only the letter text.',
    `- Save it to: \`${letterOut}\``,
  ].filter(Boolean).join('\n');

  await writeFile(outPath, content, 'utf-8');
  return outPath;
}

async function validateResumeJson(resume, schemaPath, canonicalSummaryText = null) {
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
      // Canonical summaries from user/profile.yml are fixed, approved, unbolded text.
      if (summaryPairs === 0 && sections.summary.text !== canonicalSummaryText) {
        err('/sections/summary/text', 'must contain at least 3 bold **...** phrases');
      } else if (summaryPairs > 0 && summaryPairs < 3) {
        err('/sections/summary/text', 'must contain at least 3 bold **...** phrases');
      }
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
        else if (job.bullets.length > 6) err(`/sections/experience/jobs/${j}/bullets`, 'must have <= 6 items');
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
    if (!isArr(projects) || projects.length < 2 || projects.length > 3) err('/sections/projects/items', 'must be an array with 2-3 items, ordered most relevant first');
    else {
      projects.forEach((p, i) => {
        if (!isObj(p)) return err(`/sections/projects/items/${i}`, 'must be an object');
        if (!isStr(p.name) || p.name.trim() === '') err(`/sections/projects/items/${i}/name`, 'must be a non-empty string');
        if (p.badge != null && !isStr(p.badge)) err(`/sections/projects/items/${i}/badge`, 'must be a string');
        if (p.techStackLine != null && !isStr(p.techStackLine)) err(`/sections/projects/items/${i}/techStackLine`, 'must be a string');
        if (!isArr(p.descriptionBullets) || p.descriptionBullets.length < 1) err(`/sections/projects/items/${i}/descriptionBullets`, 'must be a non-empty array');
        else if (p.descriptionBullets.length > 4) err(`/sections/projects/items/${i}/descriptionBullets`, 'must have <= 4 items');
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

    const publications = sections.publications;
    if (publications != null) {
      if (!isObj(publications) || !isArr(publications.entries) || publications.entries.length < 1) {
        err('/sections/publications', 'if present, must be an object with a non-empty entries array');
      } else {
        publications.entries.forEach((entry, i) => {
          if (!isObj(entry)) return err(`/sections/publications/entries/${i}`, 'must be an object');
          if (!isStr(entry.title) || entry.title.trim().length < 1) {
            err(`/sections/publications/entries/${i}/title`, 'must be a non-empty string (the paper/venue title)');
          }
          if (entry.url != null && (!isStr(entry.url) || entry.url.trim().length < 1)) {
            err(`/sections/publications/entries/${i}/url`, 'if present, must be a non-empty string');
          }
          if (entry.status != null && (!isStr(entry.status) || entry.status.trim().length < 1)) {
            err(`/sections/publications/entries/${i}/status`, 'if present, must be a non-empty string');
          }
          if (!isArr(entry.bullets) || entry.bullets.length < 1) {
            err(`/sections/publications/entries/${i}/bullets`, 'must be a non-empty array');
          } else {
            entry.bullets.forEach((b, bi) => {
              if (!isStr(b) || b.trim().length < 20) {
                err(`/sections/publications/entries/${i}/bullets/${bi}`, 'must be a string length >= 20');
              } else {
                for (const msg of boldMarkerProblems(b)) err(`/sections/publications/entries/${i}/bullets/${bi}`, msg);
              }
            });
          }
        });
      }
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
  const motivation = hasFlag(args, '--motivation');
  const quiet = hasFlag(args, '--quiet') || hasFlag(args, '-q');

  const jdPath = resolve(projectRoot, getArg(args, '--jd') || 'build/jd.txt');
  const userCvPath = resolve(projectRoot, 'user', 'cv.md');
  const userProfilePath = resolve(projectRoot, 'user', 'profile.yml');
  const userDigestPath = resolve(projectRoot, 'user', 'article-digest.md');
  const schemaPath = resolve(projectRoot, 'schemas', 'resume.schema.json');
  const companyNotesPath = resolve(projectRoot, 'build', 'company-notes.md');
  const labNotesPath = resolve(projectRoot, 'build', 'lab-notes.md');
  const motivationMetaPath = resolve(projectRoot, 'build', 'motivation-meta.json');

  const resumeJsonPath = resolve(projectRoot, 'build', 'resume.json');
  const resumeTexPath = resolve(projectRoot, 'build', 'resume.tex');
  const buildPdfPath = resolve(projectRoot, 'build', 'resume.pdf');
  const keywordsPath = resolve(projectRoot, 'build', 'keywords.json');
  const reportPath = resolve(projectRoot, 'build', 'report.json');
  const jobUrlPath = resolve(projectRoot, 'build', 'job-url.txt');

  const company = getArg(args, '--company');
  const role = getArg(args, '--role');
  const formatOverride = getArg(args, '--format'); // a4|letter
  const skipPdf = hasFlag(args, '--skip-pdf');
  const url = getArg(args, '--url');
  const notes = getArg(args, '--notes');
  const maxPagesArg = getArg(args, '--max-pages');
  const maxPages = maxPagesArg == null ? 2 : Number(maxPagesArg);
  if (!Number.isFinite(maxPages) || maxPages < 1) {
    throw new Error(`Invalid --max-pages value: ${maxPagesArg}`);
  }

  if (!isContinue) {
    if (!company || !role) throw new Error('Missing required args: --company "..." --role "..."');

    await clearPhase1Scratch(resolve(projectRoot, 'build'));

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
    const letterPromptPath = resolve(projectRoot, 'prompts', motivation ? 'motivation-letter.md' : 'cover-letter.md');
    for (const p of [sharedPromptPath, pdfPromptPath, letterPromptPath]) {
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
    const [sharedPrompt, pdfPrompt, letterPrompt] = await Promise.all([
      readFile(sharedPromptPath, 'utf-8'),
      readFile(pdfPromptPath, 'utf-8'),
      readFile(letterPromptPath, 'utf-8')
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
    const labNotesText = (await exists(labNotesPath)) ? await readFile(labNotesPath, 'utf-8') : null;
    const motivationMetaText = (await exists(motivationMetaPath)) ? await readFile(motivationMetaPath, 'utf-8') : null;
    await writeLetterTask({
      jdText,
      cvText,
      rawProfileYml,
      sharedPrompt,
      letterPrompt,
      company,
      role,
      companyNotesText,
      labNotesText,
      metaText: motivationMetaText,
      ...(motivation ? { letterBase: 'motivation-letter', title: 'Motivation Letter' } : {})
    });
    console.log(taskPath);

    if (url) {
      await writeFile(jobUrlPath, `${url.trim()}\n`, 'utf-8');
    }
    return;
  }

  if (!(await exists(jdPath))) {
    throw new Error(`Missing ${jdPath}. The parsed JD for this application must exist before Phase 2 (write it with Phase 1's --jd path).`);
  }

  if (!(await exists(resumeJsonPath))) {
    throw new Error(`Missing ${resumeJsonPath}. Generate it using build/agent-task.md first.`);
  }

  const resumeRaw = await readFile(resumeJsonPath, 'utf-8');
  const resume = JSON.parse(resumeRaw.replace(/^\uFEFF/, ''));

  // Guard against shipping the previous application's resume: Phase 2 always renders the
  // JD in build/jd.txt, so a stale resume.json would be silently paired with the new JD.
  if (company || role) {
    const resumeCompany = resume?.meta?.companyName || '';
    const resumeRole = resume?.meta?.roleTitle || '';
    if (company && resumeCompany && slugify(resumeCompany) !== slugify(company)) {
      throw new Error(
        `build/resume.json is for company "${resumeCompany}" but this run was started with --company "${company}".\n` +
        'It belongs to a previous application. Re-run Phase 1 for this job (build/jd.txt is regenerated for it).',
      );
    }
    if (role && resumeRole && slugify(resumeRole) !== slugify(role)) {
      throw new Error(
        `build/resume.json is for role "${resumeRole}" but this run was started with --role "${role}".\n` +
        'It belongs to a previous application. Re-run Phase 1 for this job.',
      );
    }
  }

  // Canonical summary is engine-owned: `meta.headerTitle` selects one of the three fixed
  // texts in user/profile.yml, so the JSON on disk is normalized before validation and the
  // normalized text is what gets rendered and archived.
  const profileForSummary = await loadProfile(userProfilePath);
  const canonical = applyCanonicalSummary(resume, profileForSummary);
  for (const w of canonical.warnings) console.error(`warning: ${w}`);
  if (canonical.applied && canonical.changed) {
    await writeFile(resumeJsonPath, `${JSON.stringify(resume, null, 2)}\n`, 'utf-8');
  }

  await validateResumeJson(resume, schemaPath, canonical.text);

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

  let coverage = await computeKeywordCoverage({ resumePath: resumeJsonPath, keywordsPath });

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
  const letterBase = motivation ? 'motivation-letter' : 'cover-letter';
  const letterLabel = motivation ? 'motivation-letter' : 'cover-letter';
  const letterPdfPrefix = motivation ? 'Motivation-Letter' : 'Cover-Letter';
  const motivationMeta = motivation && (await exists(motivationMetaPath))
    ? JSON.parse(String(await readFile(motivationMetaPath, 'utf-8')).replace(/^\uFEFF/, '') || '{}')
    : null;
  const motivationTemplatePath = resolve(projectRoot, 'templates', 'motivation-letter-template.html');
  const jobUrl = url || ((await exists(jobUrlPath)) ? (await readFile(jobUrlPath, 'utf-8')).trim() : '');
  const pdfOut = resolve(projectRoot, 'output', `CV-${companySlug}-${roleSlug}-${date}.pdf`);
  const letterTxtPath = resolve(projectRoot, 'build', `${letterBase}-${companySlug}-${roleSlug}.txt`);
  const letterHtmlPath = resolve(projectRoot, 'build', `${letterBase}-${companySlug}-${roleSlug}.html`);

  let pageCount = null;
  let autoTrimmed = null;

  if (!skipPdf) {
    const jdText = await readFile(jdPath, 'utf-8');
    const fit = await fitResumeToPageLimit({
      resume,
      resumeJsonPath,
      resumeTexPath,
      buildPdfPath,
      maxPages,
      profile,
      jdText,
      profilePath: userProfilePath,
    });
    pageCount = fit.pageCount;
    autoTrimmed = fit.dropped;

    if (pageCount > maxPages) {
      throw new Error(
        `CV is ${pageCount} pages (max ${maxPages}). ` +
        'Apply the space-saving order: drop conditional roles, then drop the least relevant project, then condense bullets. ' +
        'No output PDF was written.',
      );
    }

    coverage = await computeKeywordCoverage({ resumePath: resumeJsonPath, keywordsPath });
    await copyFile(buildPdfPath, pdfOut);
  }

  const texStats = await stat(resumeTexPath);
  const report = {
    paperFormat: resume?.meta?.paperFormat || 'a4',
    pageCount: skipPdf ? null : pageCount,
    maxPages,
    autoTrimmed: autoTrimmed && (autoTrimmed.roles.length || autoTrimmed.projects.length) ? autoTrimmed : null,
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
    pageCount: skipPdf ? null : pageCount,
    maxPages,
    autoTrimmed: report.autoTrimmed,
    keywordCoveragePct: coverage.coveragePct,
    keywordInjected: coverage.injected?.length || 0
  };

  const shouldPrompt = !motivation && !skipCoverLetterPrompt && !forceCoverLetter && input.isTTY && output.isTTY;
  const wantCoverLetter = motivation || forceCoverLetter || (shouldPrompt ? await (async () => {
    const rl = readline.createInterface({ input, output });
    try {
      const ans = await rl.question('Generate a cover letter too? (y/N) ');
      return String(ans || '').trim().toLowerCase().startsWith('y');
    } finally {
      rl.close();
    }
  })() : false);

  if (wantCoverLetter) {
    if (!(await exists(letterTxtPath))) {
      const taskPath = resolve(projectRoot, 'build', `${letterBase}-task.md`);
      outputJson.coverLetter = {
        status: 'missing',
        task: taskPath,
        requiredOutput: letterTxtPath,
      };
      console.error(`${letterLabel}: requested but missing. Generate it via ${taskPath} -> ${letterTxtPath}`);
    } else {
      const res = motivation
        ? await validateMotivationLetter({
            path: letterTxtPath,
            minWords: motivationMeta?.minWords ?? 400,
            maxWords: motivationMeta?.maxWords ?? 650
          })
        : await validateCoverLetter({ path: letterTxtPath });
      if (!res.ok) {
        throw new Error(`${letterLabel} invalid (${res.words} words): ${res.errors.join('; ')}`);
      }

      const fmt = resume?.meta?.paperFormat || 'a4';
      await renderCoverLetterHtml({
        coverLetterPath: letterTxtPath,
        outputPath: letterHtmlPath,
        paperFormat: fmt,
        profilePath: userProfilePath,
        resumePath: resumeJsonPath,
        templatePath: motivation ? motivationTemplatePath : undefined,
        recipient: motivation ? (motivationMeta?.recipient || '') : '',
        subject: motivation ? (motivationMeta?.subject || '') : '',
      });

      const clOut = resolve(projectRoot, 'output', `${letterPdfPrefix}-${companySlug}-${roleSlug}-${date}.pdf`);
      if (!skipPdf) {
        await generatePdf({ inputPath: letterHtmlPath, outputPath: clOut, format: fmt });
      }

      outputJson.coverLetter = {
        words: res.words,
        txt: letterTxtPath,
        html: letterHtmlPath,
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
    letterTxtPath: outputJson.coverLetter?.txt ?? null,
    letterPdfOut: skipPdf ? null : (outputJson.coverLetter?.pdf ?? null),
    letterKind: letterBase,
    companyNotesPath,
    labNotesPath,
    motivationMetaPath,
    jobUrlPath
  });
  outputJson.archive = archive;

  if (quiet) {
    const lines = [];
    if (typeof outputJson.pdf === 'string') lines.push(`pdf: ${outputJson.pdf}`);
    if (pageCount != null) lines.push(`pages: ${pageCount}/${maxPages}`);
    if (report.autoTrimmed) {
      const trimmed = [
        ...report.autoTrimmed.roles.map((r) => `role: ${r}`),
        ...report.autoTrimmed.projects.map((p) => `project: ${p}`),
      ];
      lines.push(`auto-trimmed: ${trimmed.join('; ')}`);
    }
    const inj = coverage.injected?.length || 0;
    const injList = inj ? `: ${coverage.injected.join(', ')}` : '';
    lines.push(`coverage: ${coverage.coveragePct}% (${coverage.total} keywords, ${inj} injected${injList})`);
    const cl = outputJson.coverLetter;
    if (cl) {
      if (cl.status === 'missing') lines.push(`${letterLabel}: MISSING -> ${cl.requiredOutput}`);
      else lines.push(`${letterLabel}: ${cl.words} words -> ${cl.pdf || cl.txt}`);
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

