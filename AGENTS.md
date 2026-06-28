# Resume Pipeline

Tailored resume + cover letter generator for applying to jobs.

## Project Structure

```
user/            cv.md, profile.yml, archetypes.md — YOUR DATA, replace with your own
prompts/         System prompts for the AI that generates resume.json + cover letters
schemas/         JSON schema for resume.json validation
templates/       HTML templates for rendering (locked)
scripts/         Pipeline engine scripts
build/           Working files (safe to delete between runs)
output/          Final PDFs — keep these
jobs/            Persistent job DB — symlinked to Google Drive (G:\My Drive\resume-pipeline-jobs)
```

## How to Apply to a Job (Daily Workflow)

1. User provides a LinkedIn URL (or any job posting URL)
2. Agent fetches the JD text from the URL and saves it to `build/jd.txt`
3. Agent runs: `node scripts/run.mjs --company "Company Name" --role "Role Title"`
4. Agent reads `build/agent-task.md` and generates `build/resume.json` (valid JSON)
5. Agent runs: `node scripts/run.mjs --continue --cover-letter`
6. Agent reads `build/cover-letter-task.md` and generates the cover letter text file
7. Agent runs: `node scripts/run.mjs --continue --cover-letter` again
8. Final PDFs land in `output/`

## Agent Rules

- Agent MUST generate `build/resume.json` from the instructions in `build/agent-task.md` — do NOT skip this or ask the user
- Agent MUST generate the cover letter text file when `cover-letter-task.md` specifies the path
- Agent MUST fetch the JD from the URL if the user provides one — do NOT ask them to paste it
- Agent MUST read `user/cv.md`, `user/profile.yml`, and `user/archetypes.md` to understand the candidate before running any commands
- Never invent experience, skills, companies, dates, titles, metrics, education, or certifications — only rephrase and reorder existing truth

## Candidate

Muhammad Haris Owais Ahmed — AI Research Engineer. RL, CV, LLMs, full-stack. See user/ files.

## Build Folder

`build/*` is all working files — safe to delete between jobs. Only `output/*.pdf` matters.

## Job Database

`jobs/db.json` is persistent (symlinked to Google Drive for cross-machine sync). Do NOT delete this.
- Windows: junction at `jobs/` → `G:\My Drive\resume-pipeline-jobs`
- Linux: `ln -s ~/"Google Drive/resume-pipeline-jobs" ~/Desktop/resume-pipeline/jobs`

## Auto Search & Daily Digest

- `npm run search` — Searches Adzuna API + Arbeitnow API, scores, dedupes, appends to DB
- `npm run search:dry` — Debug mode (prints results, no DB writes)
- `npm run search:stats` — Quick DB statistics
- `npm run search -- --linkedin` — Run with LinkedIn scraper enabled (requires Playwright browsers: `npx playwright install`)
- `npm run digest` — Sends email digest of new matches (requires SMTP config)
- `npm run scheduled-run` — One-shot search + digest (for Task Scheduler / cron)

### Data Sources

| Source | Type | JD Text | Auth | Status |
|--------|------|---------|------|--------|
| Adzuna | API | Full description | `app_id` in profile.yml, `RESUME_PIPELINE_ADZUNA_KEY` env var | Active |
| Arbeitnow | API | Full description | None needed | Active |
| LinkedIn | Playwright scraper | Title only (detail pages blocked) | Gated behind `--linkedin` flag | Disabled by default |

Adzuna `app_id` is in `user/profile.yml` (gitignored). `app_key` is in env var `RESUME_PIPELINE_ADZUNA_KEY`.

## Batch CV Preparation

- `npm run prepare:list` — List unprepared jobs from DB
- `npm run prepare <id1> <id2>` — Generate task files for specific jobs
- `npm run prepare:latest` — Prepare jobs from most recent search

## Workflow (all steps automated)

1. Scheduled-run searches daily, emails digest
2. User reviews email, replies with job IDs they want to apply to
3. Agent runs `npm run prepare <ids>` — generates task files per job
4. Agent generates resume.json from each `build/agent-task.md`
5. Agent runs `node scripts/run.mjs --continue --cover-letter` to render
6. Final PDFs land in `output/`

## npm Scripts

- `node scripts/run.mjs --company "X" --role "Y"` — Phase 1: generate agent task files
- `node scripts/run.mjs --continue --cover-letter` — Phase 2: render PDF (run after resume.json exists)

## Session State (2026-06-28)

### Completed
- Search rewritten: Adzuna API + Arbeitnow API replace LinkedIn/Indeed scrapers
- LinkedIn scraper preserved but disabled by default (enable with `--linkedin`)
- HTML stripping added to JD text from both APIs
- Email digest updated for dynamic source reporting
- `jobs/db.json` symlinked to `G:\My Drive\resume-pipeline-jobs`
- `RESUME_PIPELINE_ADZUNA_KEY` env var set (user scope)
- 75 jobs in DB from first real search run
- `RESUME_PIPELINE_SMTP_PASS` env var set and tested — digest email working
- Fixed archetype matching heuristic: replaced `.slice(0, 15)` substring bug with keyword-overlap matching. RL, CV, LLM, Research, and Full-Stack rules now correctly map to their intended archetypes
- Fixed hyphen normalization in `norm()` so `"full-stack"` matches `"full stack"` in job texts
- Added German language filter: `isGerman()` detects German-language JDs (≥3 German indicator words) and skips them. Report shows `germanFilterCount`
- Email digest limited to top 15 jobs (sorted by score descending)
- DB emptied and fresh search run: 57 new matches (91 German-filtered), scores now reach 35% (was 15%)

### Next Session
1. Set up Windows Task Scheduler for `npm run scheduled-run`
2. Revisit German-language jobs — could add German keyword variants to scoring or enable them with a flag
