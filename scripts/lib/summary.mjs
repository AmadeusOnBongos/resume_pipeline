import { readFile } from 'fs/promises';
import { resolve } from 'path';
import yaml from 'js-yaml';

const DEFAULT_SUMMARY_KEY = 'ai_ml_engineer';

function normalizeKey(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

// Case-insensitive header-title lookup so `meta.headerTitle` casing differences
// cannot silently fall through to the default summary.
function buildTitleIndex(byHeaderTitle) {
  const index = new Map();
  for (const [title, key] of Object.entries(byHeaderTitle || {})) {
    index.set(normalizeKey(title), key);
  }
  return index;
}

export function selectSummaryKey(profile, headerTitle) {
  const summaries = profile?.professional_summaries?.summaries || {};
  const byHeaderTitle = profile?.professional_summaries?.by_header_title || {};
  const fallback = normalizeKey(profile?.professional_summaries?.default || DEFAULT_SUMMARY_KEY);

  const configured = normalizeKey(headerTitle);
  if (configured && Object.keys(summaries).includes(configured)) return configured;

  const titleIndex = buildTitleIndex(byHeaderTitle);
  const mapped = configured ? titleIndex.get(configured) : null;
  if (mapped && summaries[mapped]) return mapped;

  return summaries[fallback] ? fallback : DEFAULT_SUMMARY_KEY;
}

export function getCanonicalSummary(profile, headerTitle) {
  const summaries = profile?.professional_summaries?.summaries || {};
  const key = selectSummaryKey(profile, headerTitle);
  const text = summaries[key];
  return { key, text: text ?? null, warnings: text ? [] : [`no summary configured for key "${key}"`] };
}

// Applies the canonical summary to a resume object in place. Returns
// { applied, key, changed, warnings } so callers can report without throwing:
// a missing canonical text must never block a render, and the resume's own
// summary text is left untouched in that case.
export function applyCanonicalSummary(resume, profile) {
  const warnings = [];
  const key = selectSummaryKey(profile, resume?.meta?.headerTitle);
  const text = profile?.professional_summaries?.summaries?.[key];

  if (!text) {
    return {
      applied: false,
      key,
      text: null,
      changed: false,
      warnings: [`professional_summaries.summaries.${key} is missing from user/profile.yml; kept the resume's own summary text`],
    };
  }

  if (!resume?.sections) resume.sections = {};
  if (!resume.sections.summary) resume.sections.summary = {};
  const changed = resume.sections.summary.text !== text;
  resume.sections.summary.text = text;
  return { applied: true, key, text, changed, warnings };
}

export async function loadProfile(profilePath) {
  const raw = await readFile(profilePath, 'utf-8');
  return yaml.load(raw) || {};
}

export async function loadCanonicalSummary(profilePath, headerTitle) {
  const profile = await loadProfile(profilePath);
  return getCanonicalSummary(profile, headerTitle);
}

export { resolve as resolvePath };
