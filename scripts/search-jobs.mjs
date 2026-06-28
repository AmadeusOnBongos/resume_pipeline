#!/usr/bin/env node
import { readFile, writeFile, mkdir, access } from 'fs/promises';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'crypto';
import yaml from 'js-yaml';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(__dirname, '..');

function hashUrl(url) {
  return createHash('sha256').update(url).digest('hex').slice(0, 12);
}

function norm(s) {
  return String(s || '').toLowerCase()
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[^\p{L}\p{N}\s-]+/gu, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

async function exists(path) {
  try { await access(path); return true; } catch { return false; }
}

function log(...args) {
  console.error('[search]', ...args);
}

function stripHtml(s) {
  return String(s || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#\d+;/g, '').replace(/\s+/g, ' ').trim();
}

const UAS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
];

function parseQueries(profile) {
  return profile.search?.queries || ['AI Engineer', 'Machine Learning Engineer', 'Reinforcement Learning OR Computer Vision OR LLM'];
}

async function loadProfile() {
  const raw = await readFile(resolve(projectRoot, 'user', 'profile.yml'), 'utf-8');
  return yaml.load(raw) || {};
}

async function loadDb() {
  const p = resolve(projectRoot, 'jobs', 'db.json');
  if (!(await exists(p))) {
    return { _meta: { last_run: null, last_run_count: 0, last_new_count: 0 }, jobs: [] };
  }
  return JSON.parse((await readFile(p, 'utf-8')).replace(/^\uFEFF/, ''));
}

async function saveDb(db) {
  await writeFile(resolve(projectRoot, 'jobs', 'db.json'), JSON.stringify(db, null, 2), 'utf-8');
}

const DEALBREAKERS = [
  { test: /\b(solutions architect|solutions engineer|forward deployed|customer engineer|pre.?sales)\b/i, reason: 'client-facing enterprise role' },
  { test: /\b(data engineer|data analytics|etl|data warehouse|tableau|power bi)\b/i, reason: 'pure data role' },
  { test: /\b(mlops|kubernetes|terraform|docker\s*compose|helm|istio)\b.{0,100}(required|must|essential)/i, reason: 'MLOps-heavy role (infra gaps)' },
  { test: /\b(speech|voice|audio)\b.{0,50}(nlp|ai|recognition|synthesis)/i, reason: 'voice/audio domain' },
  { test: /\b(annotation|labeling|label|tagging|data entry)\b/i, reason: 'pure annotation role' },
];

function checkDealBreakers(jdText, title) {
  const c = `${title || ''} ${jdText || ''}`;
  for (const d of DEALBREAKERS) { if (d.test.test(c)) return d.reason; }
  return null;
}

function matchArchetypeToRule(rule, archetypes) {
  const ruleKws = (rule.when_jd_mentions || []).join(' ').toLowerCase();
  let best = null, bestScore = -1;
  for (const a of archetypes) {
    const nameWords = norm(a.name).split(/\s+/).filter(w => w.length > 2);
    const matches = nameWords.filter(w => ruleKws.includes(w)).length;
    if (matches > bestScore) {
      bestScore = matches;
      best = a;
    }
  }
  return best;
}

const GERMAN_INDICATORS = [
  'aufgaben', 'anforderungen', 'kenntnisse', 'erfahrung', 'bewerbung',
  'wir suchen', 'ihr profil', 'abgeschlossenes', 'studium',
  'eigenverantwortlich', 'einarbeitung', 'unbefristet',
  'schwerbehinderte', 'gleichstellung', 'voraussetzung', 'einsatzort',
  'befristet', 'vergütung', 'einstellung', 'arbeitszeit',
  'betriebliche', 'altersvorsorge', 'weiterbildung',
  'fachliche', 'persönliche', 'setzen wir', 'bieten wir', 'erwarten wir',
];

function isGerman(text) {
  const n = norm(text);
  const hits = GERMAN_INDICATORS.filter(w => n.includes(w)).length;
  return hits >= 3;
}

function scoreJob(jdText, title, company, profile) {
  const rules = profile.framing_rules || [];
  const archetypes = profile.target_roles?.archetypes || [];
  const n = norm(jdText);
  const nTitle = norm(title || '');
  const nCompany = norm(company || '');
  let best = { score: 0, archetypeLabel: null, fit: 'unknown' };

  for (const rule of rules) {
    const kws = rule.when_jd_mentions || [];
    if (!kws.length) continue;
    const matchesInJd = kws.filter(kw => n.includes(kw.toLowerCase()));
    const matchesInTitle = nTitle ? kws.filter(kw => nTitle.includes(kw.toLowerCase())) : [];
    const matches = new Set([...matchesInJd, ...matchesInTitle]);
    const raw = matches.size / Math.min(kws.length, 15);
    const a = matchArchetypeToRule(rule, archetypes);
    const mult = (a?.fit || 'secondary') === 'primary' ? 1.0 : 0.7;
    const w = Math.round(raw * mult * 100);
    if (w > best.score) {
      best = { score: w, archetypeLabel: rule.summary_angle?.split('.')[0].trim() || kws.slice(0, 3).join(', '), fit: a?.fit || 'secondary' };
    }
  }
  if (best.score < 15) {
    const gm = (profile.target_roles?.primary || []).filter(r => n.includes(norm(r)) || nTitle.includes(norm(r))).length;
    if (gm > 0) { best.score = Math.max(best.score, 20); best.archetypeLabel = 'AI/ML Engineer (general)'; best.fit = 'primary'; }
  }
  if (best.score < 15) {
    const companyMatch = (profile.target_roles?.primary || []).filter(r => nCompany.includes(norm(r))).length;
    const aiKeywords = ['ai', 'artificial intelligence', 'machine learning', 'deep learning', 'data science', 'research'];
    const titleMatch = aiKeywords.filter(kw => nTitle.includes(kw)).length;
    if (companyMatch > 0 || titleMatch > 0) { best.score = Math.max(best.score, 15); best.archetypeLabel = 'AI/ML (title match)'; best.fit = 'primary'; }
  }
  return best;
}

// --- Cookie dismiss helper (for LinkedIn) ---

async function dismissCookies(page) {
  const texts = ['Accept', 'Accept all', 'Alle akzeptieren', 'Zulassen', 'Reject', 'Alle ablehnen', 'Allow all', 'Allow'];
  for (const t of texts) {
    try {
      const btn = page.locator(`button:has-text("${t}")`).first();
      if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await btn.click({ timeout: 3000 });
        await sleep(500);
      }
    } catch {}
  }
}

// --- LinkedIn scraper (gated behind config -- linkedin.enabled: true) ---

async function scrapeLinkedIn(browser, queries) {
  const results = [];
  const ctx = await browser.newContext({ userAgent: UAS[rand(0, UAS.length - 1)], viewport: { width: rand(1200, 1400), height: rand(800, 900) } });
  const page = await ctx.newPage();

  try {
    for (const query of queries) {
      const url = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(query)}&location=Germany&f_TPR=r86400`;
      log(`LinkedIn query: ${query}`);
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
      await sleep(rand(2000, 3000));
      await dismissCookies(page);
      await sleep(rand(500, 1000));

      await page.evaluate(() => {
        const d = document.querySelector('button.modal__dismiss, button.cta-modal__dismiss-btn');
        if (d) d.click();
      });
      await sleep(rand(500, 1000));

      const cards = await page.evaluate(() => {
        const items = [];
        document.querySelectorAll('ul.jobs-search__results-list li').forEach(li => {
          const card = li.querySelector('.base-card, .job-search-card');
          const link = card?.querySelector('a.base-card__full-link') || li.querySelector('a[href*="/jobs/view/"]');
          if (!link) return;
          const href = link.getAttribute('href') || '';
          const fullUrl = href.startsWith('http') ? href.split('?')[0] : `https://www.linkedin.com${href.split('?')[0]}`;
          const title = (card?.querySelector('.base-search-card__title')?.textContent || '').trim();
          const subtitleEl = card?.querySelector('.base-search-card__subtitle');
          const company = (subtitleEl?.textContent || '').trim().replace(/^by\s+/i, '');
          const location = (card?.querySelector('.job-search-card__location')?.textContent || '').trim();
          items.push({ url: fullUrl, title, company, location });
        });
        return items;
      });

      log(`  Found ${cards.length} cards`);
      for (const c of cards.slice(0, 20)) {
        if (!c.url || !c.title) continue;
        results.push({ ...c, jdText: `${c.title} at ${c.company}. ${c.location}`, source: 'linkedin' });
      }
    }
  } catch (err) {
    log(`LinkedIn error: ${err.message.slice(0, 100)}`);
    return { error: err.message, results };
  } finally {
    await ctx.close();
  }
  return { error: null, results };
}

// --- Adzuna API ---

async function searchAdzuna(adzunaConfig, queries) {
  const results = [];
  const appId = adzunaConfig?.app_id;
  const appKey = process.env.RESUME_PIPELINE_ADZUNA_KEY;

  if (!appId) { log('Adzuna: no app_id in profile.yml'); return { error: 'no app_id', results }; }
  if (!appKey) { log('Adzuna: RESUME_PIPELINE_ADZUNA_KEY env var not set'); return { error: 'no app_key', results }; }

  for (const query of queries) {
    try {
      log(`Adzuna query: ${query}`);
      const url = `https://api.adzuna.com/v1/api/jobs/de/search/1?app_id=${appId}&app_key=${appKey}&what=${encodeURIComponent(query)}&where=Deutschland&max_days_old=3&results_per_page=50&sort_by=date`;
      const res = await fetch(url);
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        log(`Adzuna HTTP ${res.status}: ${text.slice(0, 200)}`);
        continue;
      }
      const data = await res.json();
      const count = data.results?.length || 0;
      log(`  Found ${count} results`);
      for (const r of data.results || []) {
        const title = r.title || '';
        const company = r.company?.display_name || '';
        const location = typeof r.location === 'string' ? r.location : (r.location?.display_name || '');
        const jdText = stripHtml(r.description || '');
        const jobUrl = r.redirect_url || '';
        if (!jobUrl || !title) continue;
        results.push({ url: jobUrl, title, company, location, jdText, source: 'adzuna' });
      }
      await sleep(300);
    } catch (err) {
      log(`Adzuna error: ${err.message.slice(0, 100)}`);
    }
  }
  return { error: null, results };
}

// --- Arbeitnow API ---

async function searchArbeitnow(queries) {
  const results = [];
  for (const query of queries) {
    try {
      log(`Arbeitnow query: ${query}`);
      const url = `https://www.arbeitnow.com/api/job-board-api?search=${encodeURIComponent(query)}&location=Germany&page=1`;
      const res = await fetch(url);
      if (!res.ok) {
        log(`Arbeitnow HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      const count = data.data?.length || 0;
      log(`  Found ${count} results`);
      for (const r of data.data || []) {
        const title = r.title || '';
        const company = r.company_name || '';
        const location = r.location || '';
        const jdText = stripHtml(r.description || '');
        const jobUrl = r.url || '';
        if (!jobUrl || !title) continue;
        results.push({ url: jobUrl, title, company, location, jdText, source: 'arbeitnow' });
      }
      await sleep(200);
    } catch (err) {
      log(`Arbeitnow error: ${err.message.slice(0, 100)}`);
    }
  }
  return { error: null, results };
}

// --- Main search orchestrator ---

export async function searchJobs({ dryRun = false, useLinkedIn = false } = {}) {
  const profile = await loadProfile();
  const db = await loadDb();
  const existingIds = new Set(db.jobs.map(j => j.id));

  const sources = profile.search?.sources || {};
  const queries = parseQueries(profile);

  const scanned = {};
  const failed = {};
  const companiesSeen = [];
  const allResults = [];

  // Adzuna API
  if (sources.adzuna?.enabled !== false) {
    const adzunaConfig = sources.adzuna || {};
    log('Searching Adzuna...');
    const r = await searchAdzuna(adzunaConfig, queries);
    if (r.error) failed.adzuna = r.error;
    scanned.adzuna = r.results.length;
    for (const j of r.results) {
      companiesSeen.push(j.company);
      allResults.push(j);
    }
  }

  // Arbeitnow API
  if (sources.arbeitnow?.enabled !== false) {
    log('Searching Arbeitnow...');
    const r = await searchArbeitnow(queries);
    if (r.error) failed.arbeitnow = r.error;
    scanned.arbeitnow = r.results.length;
    for (const j of r.results) {
      companiesSeen.push(j.company);
      allResults.push(j);
    }
  }

  // LinkedIn (browser-based, gated)
  if (sources.linkedin?.enabled || useLinkedIn) {
    log('Launching browser for LinkedIn...');
    let browser;
    try {
      const { chromium } = await import('playwright');
      browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
    } catch (err) {
      log(`LinkedIn: cannot launch Playwright — ${err.message}. Run: npx playwright install`);
      failed.linkedin = `Playwright error: ${err.message}`;
      scanned.linkedin = 0;
    }
    if (browser) {
      try {
        const li = await scrapeLinkedIn(browser, queries);
        if (li.error) failed.linkedin = li.error;
        scanned.linkedin = li.results.length;
        for (const j of li.results) {
          companiesSeen.push(j.company);
          allResults.push(j);
        }
      } finally {
        await browser.close();
      }
    }
  }

  const totalScanned = Object.values(scanned).reduce((a, b) => a + b, 0);
  log(`Total raw results: ${allResults.length} (${totalScanned} scanned)`);

  // Deduplicate across sources
  const seen = new Set();
  const unique = allResults.filter(r => {
    const k = r.url || r.title + r.company;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  let duplicateCount = 0, dealbreakerCount = 0, germanFilterCount = 0, lowScoreCount = 0, newMatchCount = 0;

  for (const r of unique) {
    const id = hashUrl(r.url);
    if (existingIds.has(id)) { duplicateCount++; continue; }
    if ((r.jdText?.length || 0) > 150) {
      const dbc = checkDealBreakers(r.jdText, r.title);
      if (dbc) { dealbreakerCount++; continue; }
      if (isGerman(r.jdText)) { germanFilterCount++; continue; }
    }
    const s = scoreJob(r.jdText, r.title, r.company, profile);
    if (s.score < 10) { lowScoreCount++; continue; }

    const entry = {
      id, url: r.url, company: r.company, role: r.title,
      location: r.location, score: s.score, archetype: s.archetypeLabel,
      fit: s.fit, jdText: r.jdText, source: r.source,
      found_date: new Date().toISOString().slice(0, 10),
      emailed: false, emailed_date: null, prepared: false,
    };
    newMatchCount++;
    if (!dryRun) { db.jobs.push(entry); existingIds.add(id); }
  }

  const uniqueCompanies = [...new Set(companiesSeen)].sort();

  if (!dryRun) {
    db._meta.last_run = new Date().toISOString().slice(0, 10);
    db._meta.last_run_count = totalScanned;
    db._meta.last_new_count = newMatchCount;
    await saveDb(db);
    await mkdir(resolve(projectRoot, 'build'), { recursive: true });
    await writeFile(resolve(projectRoot, 'build', 'new-jobs.json'), JSON.stringify({
      date: db._meta.last_run,
      jobs: db.jobs.filter(j => j.found_date === db._meta.last_run && !j.emailed),
    }, null, 2), 'utf-8');
  }

  const out = {
    date: new Date().toISOString().slice(0, 10), dryRun,
    scanned,
    failed,
    total: totalScanned,
    duplicateCount, dealbreakerCount, germanFilterCount, lowScoreCount,
    newMatches: newMatchCount,
    companiesSeen: uniqueCompanies.length,
    companyList: uniqueCompanies,
  };
  await mkdir(resolve(projectRoot, 'build'), { recursive: true });
  await writeFile(resolve(projectRoot, 'build', 'search-report.json'), JSON.stringify(out, null, 2), 'utf-8');

  log(`Done. ${newMatchCount} new matches out of ${unique.length} unique results (${germanFilterCount} German-filtered).`);
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  const useLinkedIn = args.includes('--linkedin');

  if (args.includes('--stats')) {
    const db = await loadDb();
    const emailed = db.jobs.filter(j => j.emailed).length;
    const prepared = db.jobs.filter(j => j.prepared).length;
    const bySource = {};
    for (const j of db.jobs) {
      bySource[j.source] = (bySource[j.source] || 0) + 1;
    }
    console.log(JSON.stringify({ totalJobs: db.jobs.length, emailed, prepared, lastRun: db._meta.last_run, bySource }, null, 2));
    return;
  }

  const r = await searchJobs({ dryRun: args.includes('--dry-run'), useLinkedIn });
  console.log(JSON.stringify(r, null, 2));
}

const isCli = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) main().catch(err => { console.error(`search-jobs error: ${err.message}`); process.exit(1); });
