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
   - `sections.summary`, `sections.experience`, `sections.projects` grounded strictly in `user/cv.md` + `user/profile.yml` — never invent. Respect `do_not_claim` (e.g. Kubernetes, Terraform, AWS, Cloud, Microservices, Angular). Summary: copy `professional_summaries.summaries[<key mapped to this variant's headerTitle>]` verbatim from `user/profile.yml` — no bold, no rewording. The printed summary is off by default (`meta.showSummary` false); it renders only when set to true. Bullets ≥60 chars, ≥2 `**bold**` per job/project.
   - Projects: 2–3 maximum, ordered most relevant first; default 2. Roles: include the core roles and only the conditional roles that fit the variant. Keep 5–6 bullets for highly relevant roles and 4 for less relevant roles.
   - Publications: off by default (`meta.showPublications` false). Omit `sections.publications` from the generic CVs unless the user explicitly asks; do not carry over any "under review"/"submitted to AAAI" wording — reflect the current status in `user/cv.md` verbatim.
   - The CV must fit 2 A4 pages. The Languages / Further Qualifications section is removed from the template; do not add it.
4. **Render each to PDF** (the template `templates/cv-template.tex` is LOCKED; static sections are hardcoded):
   - `node scripts/render-latex.mjs --resume generic/<x>.json --out build/generic-<x>.tex`
   - `node scripts/compile-pdf.mjs build/generic-<x>.tex generic/<x>.pdf --max-pages 2`
   - PDFs live only in `generic/`, beside the JSONs, for on-the-go use. `compile-pdf.mjs` compiles inside `build/` and copies only the final PDF, so `generic/` receives no `.tex` scratch. If a PDF exceeds 2 pages, trim the JSON (drop the least relevant project, then conditional roles, then bullets) and re-render.
5. **Report briefly**: the three PDF paths and a note that the JSONs were rewritten from current truth.

Do NOT run a keyword-coverage check — these are generic reference CVs, there is no job description to match against, and the skills the check would flag live in the template's hardcoded Skills section rather than in the JSON.

## Terminal Etiquette

- Keep replies short; the user does not need the reasoning chain.
- Never invent content just to reuse an old bullet. Note: `generic/` is gitignored (`.gitignore`), so there is no git diff to review — keep the JSONs and PDFs only for on-the-go use.

## Gotchas

- Rendering does not run `run.mjs` validation — double-check each JSON against the rules in step 3 before rendering.
- `compile-pdf.mjs` compiles inside `build/` and copies only the final PDF, so `generic/` holds only the three JSONs and three PDFs. `build/*` is scratch, safe to clean.
- Don't overwrite `optimistic` facts — if `cv.md` dropped a skill/company, remove it from the generic CVs too (both JSON and PDF).