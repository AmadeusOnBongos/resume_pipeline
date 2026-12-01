---
name: academic-application
description: Generate a tailored academic application for a research posting — tailored CV (with publications) + a formal motivation letter. Use when the user shares a job URL or posting text for a PhD position, research assistant (RA), researcher, postdoc advertised with a motivation letter, working-student role in a research group, or any academic posting where applicants attach a motivation/cover letter. Produces resume.json (incl. sections.publications), LaTeX/PDF render, motivation-letter validation + PDF, and archive, plus a user-side materials checklist. Load ONLY for academic-application tasks (not regular industry applications — use apply-to-job or cv-only).
---

# Academic Application Workflow (PhD / Research / RA)

Generate a tailored CV + motivation letter for a single academic position and archive it. Same pipeline as `apply-to-job` (script, truth sources, prompts) but with `--motivation` letter mode: prompt `prompts/motivation-letter.md`, validator `scripts/validate-motivation-letter.mjs` (400–500 words default), template `templates/motivation-letter-template.html` (formal A4: sender + recipient block, place/date, bold subject/reference), output `Motivation-Letter-*.pdf`, archived as `motivation-letter.txt/pdf`.

Skips `apply-to-job` when the posting is academic (PhD, working student in research group, RA, researcher) or explicitly asks for a motivation letter.

## Environment

Runs on Windows (desktop) and Linux Mint (laptop).

- **Windows**: prepend MiKTeX to PATH before any compile command:
  ```powershell
  $env:Path = "C:\Users\haris\AppData\Local\Programs\MiKTeX\miktex\bin\x64;" + $env:Path
  ```
- **Linux Mint**: TeX Live via apt (`sudo apt install -y texlive-xetex texlive-latex-extra fonts-montserrat`); `xelatex` already on PATH.

## Workflow

1. **Get the JD.** Fetch the posting text → `build/jd.txt`. If the site is JS-rendered and the fetch is empty, ask the user to paste it.
2. **Check state.** `node scripts/state.mjs` (terse), then `npm run clean:build` to clear the previous application's stale scratch before writing steps 3–4's new files (preview with `npm run clean:build:dry`). It wipes all `build/` scratch, including `build/tmp`; `build/jd.txt` is kept only when no identical copy exists in `archive/`. Never delete `output/`, `generic/`, or anything under `archive/`.
3. **Parse posting facts** → `build/motivation-meta.json`. Copy values verbatim from the posting; use the placeholder form and omit keys the posting does not state:
   ```json
   {
     "recipient": "<named contact, department, postal address exactly as printed in the posting>",
     "subject": "<exact posting title, plus the reference number in parentheses when the posting gives one>",
     "minWords": 400,
     "maxWords": 500,
     "profile": "<profile/track name, only when the posting lists several>"
   }
   ```
   Capture from the JD: reference number (Kennziffer) — mandatory in subject when given, the named contact/address, which profile/track to apply under, the posting's stated length (override minWords/maxWords), required materials, referee count, language, deadline.
4. **Research the group** → `build/lab-notes.md`: the PI/lab, what they study, 1–2 concrete recent works/frameworks/tools (from the JD itself, the lab website, and/or paper pages). Only claims you can cite are allowed in the letter.
5. **Phase 1.** `node scripts/run.mjs --company "<institution or company name>" --role "<short truthful role>" --url "<URL>" --motivation`
   → writes `build/agent-task.md` + `build/motivation-letter-task.md` (letter task includes lab-notes + motivation-meta when present).
6. **Read** `build/agent-task.md` fully — authoritative resume instruction.
7. **Write** `build/resume.json`. For academic positions **always include `sections.publications`** (Case A). Ground everything in `user/cv.md` + `user/profile.yml` — never invent facts.
8. **Phase 2 (resume PDF).** `node scripts/run.mjs --continue --motivation --quiet`. Expect `motivation-letter: MISSING -> ...`; proceed to the next step.
   - Phase 2 enforces a hard 2-page limit. If it reports a page overflow, apply the space-saving order (drop conditional roles, then drop the least relevant project, then condense bullets) and re-run.
9. **Write the motivation letter** to the exact "Save it to:" path from `build/motivation-letter-task.md` (e.g. `build/motivation-letter-<company-slug>-<role-slug>.txt`), following that task + `build/lab-notes.md` + `build/motivation-meta.json`.
10. **Validate:** `node scripts/validate-motivation-letter.mjs <path>` (add `--min-words/--max-words` only if the posting overrides). Must pass: 400–500 words, no em dash `—`, no pipeline mentions.
11. **Phase 2 (letter PDF + archive).** Re-run `node scripts/run.mjs --continue --motivation --quiet` — renders the letter and archives.
12. **Report briefly:** PDF paths, keyword coverage %, injected keywords, honest-gap flags, and the **user-side materials checklist**: transcripts + degree certificates (+ certified translations for any non-EU/foreign-language documents the posting requires), referee contact details (2–3, no letters) on the application, single combined PDF if the portal asks, English proficiency proof if stated, and the posting's own deadline and reference number with the submission route. Never generate these — they are user steps.

## resume.json Rules (enforced by validation + schema)

- `meta.headerTitle` MUST be one of `preferences.title_options` in `user/profile.yml` (PhD positions are typically not read by automated screeners; use the closest existing option, e.g. "Reinforcement Learning Engineer", do not invent a PhD-specific title).
- Summary ≤650 chars: copy `sections.summary.text` verbatim from `professional_summaries` in `user/profile.yml`, selected by `meta.headerTitle` via `by_header_title`. No bold markers, no rewording. The printed summary is off by default (`meta.showSummary` false); it renders only when set to true.
- Bullets ≥60 chars; ≥2 `**bold**` phrases per job and per project.
- `meta.keywords`: 15–20 honest JD keywords matching true experience; goal ≥70% coverage.
- Never claim anything under `truth_constraints.do_not_claim`.
- `sections.publications` model: `{ "entries": [{ "title": string, "url"?: string, "status"?: string, "bullets": [string] }] }`, rendered only when present. Render PROJECT-LIKE: bold title (hyperlinked to the official submission URL when known) + optional italic status in parentheses (verbatim from `user/cv.md` — never invent venue facts) + bullets on what the paper is about; LAST bullet notes the degree project it originated from, exactly as written in `user/cv.md`.
- `sections.projects`: for academic positions use **2–3 relevant projects, ordered most relevant first; default to 2**. One major piece of work is already covered as `sections.publications`, so the projects section should carry only the strongest remaining signals — each chosen to support a distinctive JD keyword (e.g. a generative/LLM project, a predictive-modeling project). If the CV exceeds 2 pages, drop the least relevant project and keep 2. Never list the publication's source project in `sections.projects` (absolute rule). Do NOT repeat projects already visible in work-experience bullets unless they add technical depth; drop them if the CV exceeds 2 pages.

## Publications vs thesis project (STRICT, all CVs)

- Read the publication and degree-project facts from `user/cv.md`; never restate a venue, title, or review status from memory or from a previous run.
- **Case A** (always for PhD/RA/researcher): include `sections.publications` — project-like entry: the manuscript as titled in `user/cv.md` (hyperlinked to its official submission URL when known) + italic status verbatim from `user/cv.md` + bullets on what the paper is about + a LAST bullet noting the degree project it came from. **Do NOT** also list that same project in `sections.projects` (absolute rule). With it (as a publication) and its coverage in the work-experience bullets, `sections.projects` carries **2–3** other projects, defaulting to 2 (per the Rules above).
- **Case B** (only when publications are omitted): that project may appear in `sections.projects`, but its bullets MUST state its publication status exactly as written in `user/cv.md`.
- Never list the same work twice (project AND publication) in one resume.

## Motivation Letter Rules

- Address the named recipient from the posting. State the position, the reference number, and the profile applied under in the subject line.
- First person, formal academic restraint, 400–500 words. Answer: why this topic (tied to your thesis/manuscript), why this group (cite 1–2 real items), what you contribute (evidenced methods), and a brief long-term direction. Include a 2–3 topic research-interests paragraph ONLY when the posting explicitly asks for research interests, a proposal, or intended topics; never restate the JD task list, and never frame the project's exact intersection as a lifelong goal.
- Curb enthusiasm and honesty gap: do NOT claim your experience mirrors the group's research. If the domain is new to you (e.g. a field outside your own specialisms), say so plainly early and point at the 1–2 aspects that genuinely overlap. Never write "precisely the setting I want to work in", "the ideal point of connection", or present the project's exact combination as your lifelong goal.
- Keep contributions accurate: if one project produced the manuscript, say so; do not let separate (unpublished) projects read as the published one.
- Never mention the pipeline/tooling/agent. Never repeat CV bullets wholesale. No invented titles/venues/acceptance status — manuscript titles, venues, and review status come verbatim from `user/cv.md`, never from a previous run or from memory.

## Terminal Etiquette

- Pass `--quiet` to every `run.mjs` call. Do not read `build/report.json` unless the quiet line lacks detail.
- Never open `archive/` or prior applications unless the user asks.
- Keep replies short.

## Gotchas

- Re-running Phase 2 is idempotent within the same day (archive id embeds the date).
- `build/job-url.txt` is written by Phase 1 when a URL is given.
- Company/role flags drive archive + filenames; keep them short and accurate (e.g. company "<institution name>", role "<short truthful role>"). They must match the posting, not a previous application.
- The CV has a hard 2-page limit enforced by Phase 2. The Languages / Further Qualifications section is removed from the template; do not try to re-add it. `meta.compactSkills` remains available but is not used by default.
- The `cold-email` skill covers cold outreach only (it attaches an existing `generic/` CV, not this application's tailored one) and does not write follow-ups.