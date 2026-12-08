---
name: cv-only
description: Generate a tailored resume (CV) without a letter when the user explicitly requests CV-only or the posting expressly forbids letters. Produces resume.json, PDF, keyword report, and archive. Use ONLY for resume-only job tasks; an optional or unmentioned letter does not trigger this skill.
---

# CV-Only Workflow

Generate a tailored resume for a single job and archive it, skipping the cover letter entirely. Same pipeline as `apply-to-job` minus the letter steps; pass `--skip-cover-letter` explicitly so even a TTY invocation never asks an interactive question.

If the job also needs a cover letter, load the `apply-to-job` skill instead.

When invoked by `batch-applications`, follow its unattended recovery/continuation rules instead of asking the user for pasted text or clarification.

## Environment

Runs on Windows (desktop) and Linux Mint (laptop).
- **Windows**: prepend MiKTeX to PATH before any render/compile command:
  ```powershell
  $env:Path = "C:\Users\haris\AppData\Local\Programs\MiKTeX\miktex\bin\x64;" + $env:Path
  ```
- **Linux Mint**: TeX Live via apt (`sudo apt install -y texlive-xetex texlive-latex-extra fonts-montserrat`); `xelatex` already on PATH. Nothing extra if it already renders.

## Workflow

1. **Get the JD.** Fetch the posting text and save to `build/jd.txt`. Prefer fetching over asking the user to paste. If the site is JS-rendered (e.g. Workday) and the fetch comes back empty, ask the user to paste the JD text.
2. **Check state.** Run `node scripts/state.mjs` first (terse), then `npm run clean:build` to clear the previous job's stale scratch (preview with `npm run clean:build:dry`). It wipes all `build/` scratch, including `build/tmp`; `build/jd.txt` is kept only when no identical copy exists in `archive/`. Never delete `output/`, `generic/`, or anything under `archive/`.
3. **Phase 1.** Run: `node scripts/run.mjs --company "Company" --role "Role" --url "<URL>" --quiet`. This writes `build/agent-task.md` + `build/cover-letter-task.md` (ignore the letter task) and clears its own stale scratch.
4. **Read** `build/agent-task.md` — it is the authoritative per-job resume instruction (keywords, summary rules, framing). Read it fully.
5. **Write** `build/resume.json` following `build/agent-task.md`. Generate only: `meta`, `sections.summary`, `sections.experience`, `sections.projects`. Ground everything in `user/cv.md` + `user/profile.yml` — never invent facts.
6. **Render (resume PDF + archive).** Run: `node scripts/run.mjs --continue --skip-cover-letter --quiet`. Do NOT pass `--cover-letter`. This renders the resume PDF and archives the application with no cover letter.
   - Phase 2 enforces a hard 2-page limit. If it reports a page overflow, apply the space-saving order (drop conditional roles, then drop the least relevant project, then condense bullets) and re-run.
7. **Report briefly:** PDF path, keyword coverage %, injected keywords, any honest-gap flags. Do not narrate tool calls or dump JSON.

## Content-completeness checkpoint

Before drafting, assess every source role and relevant project in `build/selection-notes.md`, explaining significant omissions. There is no three-role limit: include the profile's core roles and matching conditional roles in the substantive draft. Consider a useful third project when it adds distinct evidence. After the first successful CV render, inspect the PDF, especially page 2; if valuable omitted evidence can fit, add the strongest omission and render once more. Preserve the two-page limit and required space-saving order; never pad bullets or change the locked template. Keep the actual JD keyword list stable during the item.

## resume.json Rules

- `meta.headerTitle` MUST be one of `preferences.title_options` in `user/profile.yml`. Never copy the job title verbatim unless generic ("Software Engineer").
- Summary: copy `sections.summary.text` verbatim from `professional_summaries` in `user/profile.yml` (the engine enforces it; see `scripts/lib/summary.mjs`). It is chosen by `meta.headerTitle` via `professional_summaries.by_header_title`, must be one of the three fixed texts, and carries no `**bold**` markers. The printed summary is off by default (`meta.showSummary` false); it renders only when set to true.
- Bullets ≥60 chars; ≥2 `**bold**` phrases per job and per project (bullets or tech stack line).
- Never claim anything under `truth_constraints.do_not_claim`. If a JD keyword is unclaimable, leave it missing from coverage — never inject dishonest keywords.
- `meta.keywords`: 15–20 honest JD keywords that match true experience. Goal ≥70% coverage with few/zero injected.
- **2-page hard limit.** The CV must fit 2 A4 pages. Space-saving order: drop conditional roles, then drop the least relevant project (3 → 2), then condense bullets. Stop as soon as it fits.
- **Roles:** follow `preferences.role_selection` in `user/profile.yml`. Always include `always_include`; include `conditional` only when the JD matches. Keep 5–6 bullets for highly relevant roles and 4 for less relevant roles; never fabricate.
- **Projects:** 2–3 maximum, ordered most relevant first; default 2. Experience bullets cover what you did/learned/contributed; project bullets cover technical details, challenges, and solutions.
- Publications vs thesis project: the publications section is off by default (`meta.showPublications` false). Omit `sections.publications` unless the user explicitly asks to show it; never enable the flag just because the JD asks for publications. If shown, the degree project it came from is NOT also added to projects (absolute rule); if omitted and that project appears, its bullets must state its status exactly as written in `user/cv.md` (e.g. "manuscript being prepared for publication").

## Terminal Etiquette

- Pass `--quiet` to every `run.mjs` call. Do not read `build/report.json` unless the quiet line lacks detail.
- Never open `archive/` or prior applications unless the user asks.
- Keep replies short; the user does not need the reasoning chain.

## Gotchas

- Re-running Phase 2 is idempotent within the same day (archive id embeds the date).
- A `cover-letter-task.md` is still written by Phase 1 — it can be ignored for CV-only runs.
- Company/role flags drive archive + filenames; keep them short and accurate.
