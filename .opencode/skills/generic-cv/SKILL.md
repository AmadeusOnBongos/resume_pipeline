---
name: generic-cv
description: Regenerate the standalone generic CVs in generic/ (ai-researcher.json, ai-engineer.json, software-engineer.json + PDFs) from the current candidate data. Use when the user asks to refresh/regenerate/update their generic or baseline CVs, make up-to-date CVs to use on-the-go, or rebuild the AI Researcher/AI Engineer/Software Engineer CV set. Load ONLY for generic-CV regeneration tasks (not for job-specific applications — use apply-to-job or cv-only).
---

# Generic-CV Regeneration

Rebuild the three standalone reference CVs in `generic/` from the current truth (`user/cv.md`, `user/profile.yml`, `user/archetypes.md`). These are the CVs you use for on-the-go applications while travelling (no computer access to the full pipeline). They are NOT part of the job pipeline — `run.mjs` never reads them — and nothing is archived here.

Regenerate them whenever the profile changes (new skills, projects, education). Expect this roughly monthly.

## Environment

Runs on Windows (desktop) and Linux Mint (laptop).
- **Windows**: prepend MiKTeX to PATH before any render/compile command:
  ```powershell
  $env:Path = "C:\Users\haris\AppData\Local\Programs\MiKTeX\miktex\bin\x64;" + $env:Path
  ```
- **Linux Mint**: TeX Live via apt (`sudo apt install -y texlive-xetex texlive-latex-extra fonts-montserrat`); `xelatex` already on PATH. Nothing extra if it already renders.

## Workflow

1. **Read the current truth**: `user/cv.md`, `user/profile.yml` (incl. `preferences.title_options`, `truth_constraints.do_not_claim`), `user/archetypes.md`. Also read `schemas/resume.schema.json` for validation constraints.
2. **Read the existing generic CVs** (`generic/ai-researcher.json`, `generic/ai-engineer.json`, `generic/software-engineer.json`) as structural + keyword precedent per archetype.
3. **Regenerate each `generic/<x>.json`** following the same rules as a tailored resume:
   - `meta.companyName: "Generic"`, `meta.roleTitle` = the archetype ("AI Researcher", "AI Engineer", "Software Engineer"), `meta.headerTitle` from `preferences.title_options` best matching the archetype, `meta.jdLanguage: "en"`, `meta.paperFormat: "a4"`.
   - `meta.archetype` from `user/archetypes.md`; `meta.keywords`: 15-20 honest keywords covering the archetype's stack (reuse/refresh the existing ones, dropping anything no longer true).
   - `sections.summary`, `sections.experience`, `sections.projects` grounded strictly in `user/cv.md` + `user/profile.yml` — never invent. Respect `do_not_claim` (e.g. Kubernetes, Terraform, AWS, Cloud, Microservices, Angular). Summary: implied-first/third person, no "I"/"my", ≤650 chars, ≥3 `**bold**` phrases; bullets ≥60 chars, ≥2 `**bold**` per job/project.
4. **Render each to PDF** (the template `templates/cv-template.tex` is LOCKED; static sections are hardcoded):
   - `node scripts/render-latex.mjs --resume generic/<x>.json --out build/generic-<x>.tex`
   - `node scripts/compile-pdf.mjs build/generic-<x>.tex output/CV-Generic-<x>-<date>.pdf` (date = `YYYY-MM-DD`)
   - copy the PDF to `generic/<x>.pdf` (same folder as the JSON, for on-the-go use).
5. **Optional sanity check** — for each CV: write `build/generic-<x>-keywords.json` as `{"keywords": [...]}` (copied from its `meta.keywords`), then run:
   `node scripts/keyword-coverage.mjs --resume generic/<x>.json --keywords build/generic-<x>-keywords.json --cv user/cv.md`
   Expect high coverage and ~0 injected. Clean up the temp keyword files afterwards.
6. **Report briefly**: the three PDF paths, any keyword-coverage surprises, and a note that the JSONs changed (git diff will show them — review before committing).

## Terminal Etiquette

- Keep replies short; the user does not need the reasoning chain.
- These CVs live in git — regenerated files show as diffs for review; never invent content just to reuse an old bullet.

## Gotchas

- Rendering does not run `run.mjs` validation — double-check each JSON against the rules in step 3 before rendering.
- `compile-pdf.mjs` leaves a `resume`/`generics-*.tex` scratch file next to the output PDF (same behavior as the pipeline); `build/*` is scratch, safe to clean.
- Don't overwrite `optimistic` facts — if `cv.md` dropped a skill/company, remove it from the generic CVs too (both JSON and PDF).