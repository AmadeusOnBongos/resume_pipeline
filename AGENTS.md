# Resume Pipeline

Tailored resume + cover letter generator (LaTeX/HTML → PDF) for job applications.

## Candidate

Muhammad Haris Owais Ahmed — AI Research Engineer (RL, CV, LLMs, full-stack). Saarbrücken, Germany.
Email mho.ahmed1998@gmail.com · +49 15212613735 · GitHub AmadeusOnBongos. Full truth lives in `user/cv.md` + `user/profile.yml` — read both before any generation.

## Inviolable Rules

- Never invent experience, skills, companies, dates, titles, metrics, education, or certifications — only rephrase/reorder existing truth.
- Never claim anything under `truth_constraints.do_not_claim` in `user/profile.yml` (Kubernetes, Terraform, AWS, Cloud, Microservices, Angular) even if the JD asks — rephrase adjacent true work instead.
- Never mention the resume pipeline or the AI tooling in any generated application (no "generated this application", no opencode/pipeline) — see `prompts/shared.md`.
- `meta.headerTitle` MUST be one of `preferences.title_options` in `user/profile.yml` — never copy the applied-for job title verbatim unless generic (e.g. "Software Engineer").
- Resume summary is engine-owned: copy `sections.summary.text` verbatim from `professional_summaries` in `user/profile.yml` (three fixed texts; `by_header_title` picks one from `meta.headerTitle`, default `ai_ml_engineer`). Never author, reword, or bold it; `run.mjs` overwrites the field before validation/render. Each must stay ≤650 chars (~6 printed lines).
- Bold key phrases with `**...**` in `resume.json` text (each job ≥2 bullets, each project ≥2). The summary is exempt: canonical text carries no bold markers.
- `templates/cv-template.tex` is LOCKED — edit only when the candidate's static data changes (new email, new degree).
- LOCKED means "no drift during normal runs", not immutable: edits are allowed during active pipeline work with the user's explicit approval, after clearly stating what will change and why.

## Archive Safety (inviolable)

- `archive/` is the permanent application log. It is APPEND-ONLY. Never delete, move, rename, or rewrite any file or folder under it — including `applications.json` — even "as cleanup" or "to fix a mistake".
- Never run Remove-Item / del / rd / rm / rmdir / any unlink or fs rm routine against a path containing `archive` or any Drive backup folder.
- If `archive/` appears missing or reduced, do NOT "fix" it by deleting or recreating. Verify the Drive mount (`G:\` on Windows) is present, then report to the user first.

## Operating Directives

- At session start, run `node scripts/state.mjs` instead of exploring `build/`/`archive/` (one-shot status: current files, last application, latest PDFs).
- Always pass `--quiet` to `node scripts/run.mjs` — terse results, no JSON dump.
- NEVER read `archive/` or past applications unless the user explicitly asks — archived history is irrelevant to the current job.
- `build/*` is scratch, safe to delete between jobs. Only `output/*.pdf` matters; `archive/` is the permanent application log.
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
- Clean scratch: `npm run clean:build` (preview with `npm run clean:build:dry`; `build/jd.txt` is removed only when an identical copy is already in `archive/`)
- Cover letter check: `node scripts/validate-cover-letter.mjs <path>`

## Structure

`user/` (candidate data) · `prompts/` (AI prompts) · `schemas/` · `templates/` (locked) · `scripts/` (engine) · `build/` (scratch) · `output/` (final PDFs) · `archive/` (permanent log)