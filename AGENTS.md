# Resume Pipeline

Tailored resume + cover letter generator (LaTeX/HTML → PDF) for job applications.

## Candidate

Muhammad Haris Owais Ahmed — AI Research Engineer (RL, CV, LLMs, full-stack). Saarbrücken, Germany.
Email mho.ahmed1998@gmail.com · +49 15212613735 · GitHub AmadeusOnBongos. Full truth lives in `user/cv.md` + `user/profile.yml` — read both before any generation.

## Inviolable Rules

- Never invent experience, skills, companies, dates, titles, metrics, education, or certifications — only rephrase/reorder existing truth.
- Never claim anything under `truth_constraints.do_not_claim` in `user/profile.yml` (Kubernetes, Terraform, AWS, Cloud, Microservices, Angular) even if the JD asks — rephrase adjacent true work instead.
- Never mention this specific resume/cover-letter pipeline or imply that an AI wrote the application (no "generated this application", no reference to this workflow). General familiarity with AI coding agents/tools (Claude, OpenCode, GitHub Copilot, etc.) is allowed as a genuine candidate skill when evidenced in `user/cv.md`, but never tie those tools to producing this application — see `prompts/shared.md`.
- `meta.headerTitle` MUST be one of `preferences.title_options` in `user/profile.yml` — never copy the applied-for job title verbatim unless generic (e.g. "Software Engineer").
- Resume summary is engine-owned: copy `sections.summary.text` verbatim from `professional_summaries` in `user/profile.yml` (three fixed texts; `by_header_title` picks one from `meta.headerTitle`, default `ai_ml_engineer`). Never author, reword, or bold it; `run.mjs` overwrites the field before validation/render. Each must stay ≤650 chars (~6 printed lines). The printed summary is off by default (`meta.showSummary` defaults to false); set `meta.showSummary: true` to render it.
- Publication section is off by default (`meta.showPublications` defaults to false); render only on explicit candidate opt-in. Publication facts must stay verbatim from `user/cv.md`.
- Bold key phrases with `**...**` in `resume.json` text (each job ≥2 bullets, each project ≥2). The summary is exempt: canonical text carries no bold markers.
- `templates/cv-template.tex` is LOCKED — edit only when the candidate's static data changes (new email, new degree).
- LOCKED means "no drift during normal runs", not immutable: edits are allowed during active pipeline work with the user's explicit approval, after clearly stating what will change and why.

## Resume Length & Content Framing (inviolable)

- Every tailored CV must fit within **2 A4 pages**. Phase 2 enforces this hard limit; a CV that exceeds it must not be copied to `output/`.
- Space-saving order is strict, checking the page count after each step and stopping as soon as the CV fits 2 pages:
  1. Drop less relevant conditional roles.
  2. Drop the least relevant project (3 → 2).
  3. Only then condense bullets in included roles/projects.
- **Roles:** follow `preferences.role_selection` in `user/profile.yml`. Always include `always_include` roles; include `conditional` roles only when the JD matches their `include_when_jd_mentions` keywords. If a role is included, keep it complete: 5–6 bullets for highly relevant roles, 4 for less relevant roles. Never fabricate a bullet to hit a count.
- **Experience framing:** what the candidate did, what they learned, and what they contributed to the role/project.
- **Project framing:** technical details, challenges faced, and how they were overcome. A project may expand on work hinted at in experience, but must add technical depth rather than restating experience bullets.
- **Projects:** 2–3 maximum, ordered most relevant first; default 2. If the CV exceeds 2 pages, drop the least relevant project and keep 2.
- **Publications:** the section is off by default (`meta.showPublications` defaults to false). Keep publication data in `user/cv.md` but omit `sections.publications`; enable `meta.showPublications: true` only when the candidate explicitly opts in (e.g. after resubmission). Never enable it merely because a JD asks for publications.
- **Publication dedup (absolute):** if `sections.publications` is rendered (`meta.showPublications` true), never list the publication's source project in `sections.projects`.
- **Other duplicates (conditional):** duplicate-looking projects are allowed only if they add technical depth and the CV fits 2 pages; drop them only when needed to meet the 2-page limit.
- **Static sections:** Education keeps everything except the Masters `Courses:` line. The Languages / Further Qualifications section is removed entirely. Skills are not trimmed by default.

## Archive Safety (inviolable)

- `archive/` is the permanent application log. It is APPEND-ONLY. Never delete, move, rename, or rewrite any file or folder under it — including `applications.json` — even "as cleanup" or "to fix a mistake".
- Never run Remove-Item / del / rd / rm / rmdir / any unlink or fs rm routine against a path containing `archive` or any Drive backup folder.
- If `archive/` appears missing or reduced, do NOT "fix" it by deleting or recreating. Verify the Drive mount (`G:\` on Windows) is present, then report to the user first.

## Scratch Files (inviolable)

- All temporary and intermediate files must be written under `build/`. This includes PDF text dumps, screenshots, converted files, test outputs, and temporary LaTeX files.
- Never write to `/tmp`, `/var/tmp`, `/private/tmp`, `%TEMP%`, `%TMP%`, or any other external temp directory.
- When a command needs an output path, pass `build/<name>`.
- Scripts must compile/convert inside `build/` and copy only the final artifact to `output/`, `generic/`, or `outreach/`.
- Never inspect global or user-level OpenCode configuration or permissions. The project-level `opencode.json` and this `AGENTS.md` are authoritative. If a permission question arises, read the project config or ask the user.

## Operating Directives

- At session start, run `node scripts/state.mjs` instead of exploring `build/`/`archive/` (one-shot status: current files, last application, latest PDFs).
- Git is read-only for agents. Never commit, push, fetch, checkout, reset, stash, or otherwise mutate the repo; the user reviews and manages all changes.
- Always pass `--quiet` to `node scripts/run.mjs` — terse results, no JSON dump.
- NEVER read `archive/` or past applications unless the user explicitly asks — archived history is irrelevant to the current job.
- `build/*` is scratch for the current job only. `npm run clean:build` wipes it; only `output/*.pdf` matters; `archive/` is the permanent application log.
- When the user provides a job URL or posting text, load the `apply-to-job` skill and follow it.
- For PhD / research assistant / researcher applications or when the posting is an academic position asking for a motivation letter, load the `academic-application` skill instead.
- For outreach (cold email to professors/research groups/companies), load the `cold-email` skill — email only, sent with an existing `generic/` CV; it does not cover follow-ups on a submitted application.
- Tooling (repo runs on Windows desktop + Linux Mint laptop):
  - Windows: prepend `C:\Users\haris\AppData\Local\Programs\MiKTeX\miktex\bin\x64` to `$env:Path` before any render/compile command.
  - Linux Mint: TeX Live via apt (`sudo apt install -y texlive-xetex texlive-latex-extra fonts-montserrat`); `xelatex` already on PATH — nothing to do if it already renders.
- Use the dedicated `Read`/`Glob`/`Grep` tools instead of shell `ls`/`find`/`cat`/`grep` — they return the same information without triggering a permission prompt.
- When a shell command genuinely needs the user's approval, say in one line what it does and why it is needed, before the approval dialog matters (i.e. don't leave them guessing at a bare prompt).

## Common Commands

- Phase 1: `node scripts/run.mjs --company "Company" --role "Role" --url "<URL>" [--motivation]`
- Phase 2: `node scripts/run.mjs --continue --cover-letter --quiet` (use `--motivation` for PhD motivation letters)
- Status: `node scripts/state.mjs`
- Clean scratch: `npm run clean:build` (preview with `npm run clean:build:dry`; wipes all `build/` scratch, including `build/tmp`, but keeps `build/jd.txt` until an identical copy is already in `archive/`)
- Cover letter check: `node scripts/validate-cover-letter.mjs <path>`

## Structure

`user/` (candidate data) · `prompts/` (AI prompts) · `schemas/` · `templates/` (locked) · `scripts/` (engine) · `build/` (all scratch) · `output/` (final PDFs) · `archive/` (permanent log)