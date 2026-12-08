---
name: apply-to-job
description: Generate a tailored resume + cover letter application for a job posting. Use when the user shares a job URL or posting text (any ATS or company careers page) or asks to apply, prepare a resume, write a cover letter, or make an application. Produces resume.json, LaTeX/PDF rendering, keyword coverage report, cover-letter validation, and archive. Load ONLY for job-application tasks.
---

# Apply-to-Job Workflow

Generate a tailored resume + cover letter for a single job and archive it. The pipeline scripts live in `scripts/`, candidate truth in `user/cv.md` + `user/profile.yml`, prompts and rules in `prompts/`, schema in `schemas/resume.schema.json`.

Prepare the cover letter even when it is optional or unmentioned. Load `cv-only` only when the user explicitly requests CV-only or the posting expressly forbids letters. If the portal only accepts a CV, prepare the optional letter and note that it may not be uploadable.

When invoked by `batch-applications`, its unattended recovery/continuation rules override instructions below to ask for pasted text or install dependencies. Never pause a batch for those actions.

## Environment

Runs on Windows (desktop) and Linux Mint (laptop). TeX/PDF rendering must work on whichever system is active.

- **Windows** — prepend MiKTeX to PATH before any render/compile command:
  ```powershell
  $env:Path = "C:\Users\haris\AppData\Local\Programs\MiKTeX\miktex\bin\x64;" + $env:Path
  ```
- **Linux Mint** — TeX Live via apt: `sudo apt install -y texlive-xetex texlive-latex-extra fonts-montserrat`. `xelatex` is then already on PATH; nothing extra is needed. If LaTeX already renders on the machine, do nothing.

## Rendering

- **Resume**: `resume.json` → `node scripts/render-latex.mjs --resume <path> --out <path>` → `.tex` → `node scripts/compile-pdf.mjs <in.tex> <out.pdf>` (XeLaTeX). The template `templates/cv-template.tex` is LOCKED; static parts (header/contact, Education, Skills) are hardcoded, dynamic parts (summary — hidden by default, experience, projects) come from `resume.json`.
- **Cover letter**: text → HTML (`render-cover-letter-html.mjs`) → PDF via Playwright (`generate-pdf.mjs`). Playwright browsers live in `%LOCALAPPDATA%\ms-playwright` on Windows and `~/.cache/ms-playwright` on Linux; if a render fails, run `npx playwright install chromium` (Linux/`install-deps` as needed).
- **Scratch**: all intermediate files go under `build/`. Never use `/tmp` or OS temp; `compile-pdf.mjs` and `generate-pdf.mjs` handle their own `build/` scratch.

## Workflow

1. **Get the JD.** Fetch the posting text and save to `build/jd.txt`. Prefer fetching over asking the user to paste. If the site is JS-rendered (e.g. Workday) and the fetch comes back empty, ask the user to paste the JD text.
2. **Check state.** Run `node scripts/state.mjs` first (terse), then `npm run clean:build` to clear the previous job's stale scratch (preview with `npm run clean:build:dry`). It wipes all `build/` scratch, including `build/tmp`; `build/jd.txt` is kept only when no identical copy exists in `archive/`. Never delete `output/`, `generic/`, or anything under `archive/`.
3. **Phase 1.** Run: `node scripts/run.mjs --company "Company" --role "Role" --url "<URL>" --quiet`. This writes `build/agent-task.md` + `build/cover-letter-task.md` (and clears its own stale scratch).
4. **Read** `build/agent-task.md` — it is the authoritative per-job resume instruction (keywords, summary rules, framing). Read it fully.
5. **Write** `build/resume.json` following `build/agent-task.md`. Generate only: `meta`, `sections.summary`, `sections.experience`, `sections.projects`. Ground everything in `user/cv.md` + `user/profile.yml` — never invent facts.
6. **Phase 2 (resume PDF).** Run: `node scripts/run.mjs --continue --cover-letter --quiet`. If it reports `cover-letter: requested but missing...`, proceed to step 7; otherwise a cover letter already exists.
   - Phase 2 enforces a hard 2-page limit. If it reports a page overflow, apply the space-saving order (drop conditional roles, then drop the least relevant project, then condense bullets) and re-run.
7. **Write the cover letter** to the exact path from the "Save it to:" line in `build/cover-letter-task.md` (e.g. `build/cover-letter-<company-slug>-<role-slug>.txt`), following `build/cover-letter-task.md`.
8. **Validate** the cover letter: `node scripts/validate-cover-letter.mjs <path>` — must pass (250–400 words, no em dash `—`, no forbidden phrasing).
9. **Phase 2 (cover letter PDF + archive).** Run the same command again: `node scripts/run.mjs --continue --cover-letter --quiet`. This renders the letter PDF and archives the application.
10. **Report briefly:** PDF paths, keyword coverage %, injected keywords, any honest-gap flags. Do not narrate tool calls or dump JSON.

## Content-completeness checkpoint

Before drafting, assess every source role and relevant project in `build/selection-notes.md`, with rationale for significant omissions. Follow the profile's core/conditional policy; there is no three-role limit. Start with all matching roles and 2-3 useful projects, not a pre-trimmed guess. After the first successful CV render, inspect the PDF and compare page-2 space with the notes. If valuable omitted evidence can fit, add the strongest omission and render once more. Keep the two-page limit, required space-saving order, and locked template. Never fabricate bullets to meet a count. Keep the original JD keyword list stable rather than inflating coverage by replacing terms.

## resume.json Rules (also enforced by validation)

- `meta.headerTitle` MUST be one of `preferences.title_options` in `user/profile.yml`. Never copy the job title verbatim unless generic ("Software Engineer").
- Summary: copy `sections.summary.text` verbatim from `professional_summaries` in `user/profile.yml` (the engine enforces it; see `scripts/lib/summary.mjs`). It is chosen by `meta.headerTitle` via `professional_summaries.by_header_title`, must be one of the three fixed texts, and carries no `**bold**` markers. The printed summary is off by default (`meta.showSummary` false); it renders only when set to true.
- Bullets ≥60 chars; ≥2 `**bold**` phrases per job and per project (bullets or tech stack line).
- Never claim anything under `truth_constraints.do_not_claim`. If a JD keyword is unclaimable, leave it missing from coverage — never inject dishonest keywords.
- `meta.keywords`: 15–20 honest keywords from the JD that match true experience. Goal is ≥70% coverage with few/zero injected.
- **2-page hard limit.** The CV must fit 2 A4 pages. Space-saving order: drop conditional roles, then drop the least relevant project (3 → 2), then condense bullets. Stop as soon as it fits.
- **Roles:** follow `preferences.role_selection` in `user/profile.yml`. Always include `always_include`; include `conditional` only when the JD matches. Keep 5–6 bullets for highly relevant roles and 4 for less relevant roles; never fabricate.
- **Projects:** 2–3 maximum, ordered most relevant first; default 2. Experience bullets cover what you did/learned/contributed; project bullets cover technical details, challenges, and solutions.
- Publications vs thesis project: the publications section is off by default (`meta.showPublications` false). Omit `sections.publications` unless the user explicitly asks to show it; never enable the flag just because the JD asks for publications. If shown, the degree project it came from is NOT also added to `sections.projects` (absolute rule); if omitted and that project appears in projects, its bullets must state its status exactly as written in `user/cv.md` (e.g. "manuscript being prepared for publication"). For academic positions use the `academic-application` skill instead.

## Cover Letter Rules

- Follow `build/cover-letter-task.md` and `prompts/cover-letter.md`. Address the contact person by name when known. State the position/ref, draw one-to-two honest bridges between your research and the role, note locale/logistics only if relevant (relocation, start availability).
- German policy: apply to German-language postings as normal — plenty of German postings do not actually require German, and the CV/letter are still written in `preferences.language`. Skip a posting only when its JD explicitly states German is required.

## Terminal Etiquette

- Pass `--quiet` to every `run.mjs` call. Do not read `build/report.json` unless you need details the quiet line lacks (it prints coverage + injected).
- Never open `archive/` or prior applications unless the user asks.
- Keep replies short; the user does not need the reasoning chain.

## Gotchas

- Re-running Phase 2 is idempotent **within the same day** (the archive id embeds the date, so the record is replaced). A re-run on a later calendar day creates a separate dated record/dir.
- `build/job-url.txt` is written by Phase 1 when a URL is given.
- `generic/*.json` (ai-researcher, ai-engineer, software-engineer) are standalone reference CVs for on-the-go applications while travelling. The pipeline never reads them; refresh them via the `generic-cv` skill when the profile changes.
- Company/role flags drive archive + filenames; keep them short and accurate.
- The `cold-email` skill covers cold outreach only (it attaches an existing `generic/` CV); it does not write follow-ups for a submitted application.
