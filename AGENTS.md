# Resume Pipeline

Tailored resume + cover letter generator for applying to jobs.

## Project Structure

```
user/            cv.md, profile.yml — YOUR DATA, replace with your own
prompts/         System prompts for the AI (resume, cover letter, shared rules)
schemas/         JSON schema for resume.json validation
templates/       LaTeX + HTML templates for rendering (locked)
scripts/         Pipeline engine scripts
build/           Working files (safe to delete between runs)
output/          Final PDFs — keep these
archive/         Application log — auto-created by Phase 2 (persistent)
```

## How to Apply to a Job (Daily Workflow)

1. User provides a LinkedIn URL (or any job posting URL)
2. Agent fetches the JD text from the URL and saves it to `build/jd.txt`
3. Agent runs: `node scripts/run.mjs --company "Company Name" --role "Role Title" --url "<job URL>"`
4. Agent reads `build/agent-task.md` and generates `build/resume.json` (valid JSON)
5. Agent runs: `node scripts/run.mjs --continue --cover-letter`
   - This renders `resume.json` → `resume.tex` via LaTeX, compiles to PDF via XeLaTeX
   - Cover letter is still rendered via HTML + Playwright
6. Agent reads `build/cover-letter-task.md` and generates the cover letter text file
7. Agent runs: `node scripts/run.mjs --continue --cover-letter` again
8. Final PDFs land in `output/`
9. **Every Phase 2 run auto-archives** the application to `archive/`:
   - `archive/applications.json` stores company, role, job URL, dates, keyword coverage, and relative file paths
   - `archive/<company>-<role>-<date>/` holds copies of `jd.txt`, `resume.json`, `report.json`, `resume.pdf`, and `cover-letter.*` — so the exact JD and materials sent survive even after the posting is deleted
   - Re-runs update the same record (idempotent); no manual archiving step needed

## Agent Rules

- Agent MUST generate `build/resume.json` from the instructions in `build/agent-task.md` — do NOT skip this or ask the user
- Agent MUST generate the cover letter text file when `cover-letter-task.md` specifies the path
- Agent MUST fetch the JD from the URL if the user provides one — do NOT ask them to paste it
- Agent MUST read `user/cv.md` and `user/profile.yml` to understand the candidate before running any commands
- Never invent experience, skills, companies, dates, titles, metrics, education, or certifications — only rephrase and reorder existing truth
- Never claim technologies listed under `truth_constraints.do_not_claim` in `user/profile.yml`, even if the JD asks for them or keyword coverage drops — rephrase adjacent true work instead
- Never reference the resume pipeline or the AI tooling used to produce the application itself (no "generated this application", no mention of opencode/pipeline), and never mention any project that is not listed in `user/cv.md` or `user/profile.yml` — see `prompts/shared.md`
- Resume summaries must use implied-first/third person (never "I"/"my") with a single consistent voice and tense — see `prompts/pdf.md`
- For internship / working-student JDs (Werkstudent, Praktikum, HiWi), the student framing rule in `user/profile.yml` takes precedence and summaries open from `narrative.student_exit_story` instead of the career-transition exit story — see `prompts/pdf.md` steps 5–6
- `meta.headerTitle` (the title under the candidate's name) MUST be one of `preferences.title_options` in `user/profile.yml` — never copy the applied-for job title verbatim unless it is generic (e.g. "Software Engineer")
- Professional Summary must fit within 6 printed lines (~650 chars max) — detail belongs in the bullets
- Mark short high-signal phrases with `**...**` inside resume.json text (summary: >= 3, each job: >= 2 bullets, each project: >= 2) so key phrases render bold for skimmability — see `prompts/pdf.md` step 10

## Candidate

Muhammad Haris Owais Ahmed — AI Research Engineer. RL, CV, LLMs, full-stack, plus Software/Platform/Backend engineering. See user/ files.

## Build Folder

`build/*` is all working files — safe to delete between jobs. Only `output/*.pdf` matters; `archive/` is the persistent application log (never delete).

## Rendering Pipeline

- **Resume**: `resume.json` → `render-latex.mjs` → `resume.tex` → XeLaTeX → PDF
- **Cover letter**: cover letter text → `render-cover-letter-html.mjs` → HTML → Playwright → PDF

## LaTeX Template (static vs dynamic)

`templates/cv-template.tex` is the single resume template. It is **locked** — do not edit it per job.

- **Static (hardcoded in template)**: name, contact, Education, Skills, Further Qualifications
- **Dynamic (from `resume.json`, per job)**: `meta.roleTitle` (applied role, drives filenames), `meta.headerTitle` (displayed under the name — must come from `preferences.title_options`), `sections.summary`, `sections.experience`, `sections.projects` (2-4 projects) — with `**...**` bold markers inside text for key phrases
- Edit the template only when the candidate's static data changes (e.g. new email, new degree).

## LaTeX Tooling

Requires: `texlive-xetex`, `texlive-latex-extra`, `fonts-montserrat`

Install: `sudo apt install -y texlive-xetex texlive-latex-extra fonts-montserrat`

## npm Scripts

- `node scripts/run.mjs --company "X" --role "Y"` — Phase 1: generate agent task files
- `node scripts/run.mjs --continue --cover-letter` — Phase 2: render PDF (run after resume.json exists)
- `node scripts/render-latex.mjs` — render resume.json → resume.tex
- `node scripts/compile-pdf.mjs <input.tex> <output.pdf>` — compile LaTeX to PDF
