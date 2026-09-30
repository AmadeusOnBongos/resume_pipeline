---
name: cold-email
description: Research a company, research group, or professor and produce a tailored cold email (<=300 words, plain text) with a tailored CV PDF for outreach. Use when the user shares a link to a company, job posting, research group, or professor and wants to cold-email or reach out to them, ask a professor/group about openings (research assistant, PhD, HiWi/working student), send a cold introduction with their CV, or write an HR/hiring-manager follow-up for an application made via apply-to-job or cv-only. Load ONLY for outreach tasks, not for job applications (use apply-to-job or cv-only).
---

# Cold-Email Workflow

Produce research-backed outreach. Two modes:

- **Mode A - cold outreach (no application):** research a company / research group / professor, write a <=300-word email, and build a tailored CV PDF to go with it.
- **Mode B - follow-up for an application you already submitted** via `apply-to-job` or `cv-only`: reuse the run's existing CV PDF and write a short, targeted note to HR / the hiring manager.

Workflow trigger convention:
- *"Apply, then cold-email"* -> run `apply-to-job` (or `cv-only`) first, then this skill in Mode B.
- *"Just generate a cold email with a CV"* -> this skill in Mode A.

Pipeline truth lives in `user/cv.md` + `user/profile.yml`; shared rules in `prompts/shared.md`; CV rules in `prompts/pdf.md`. All truth rules from the application pipeline apply here unchanged.

## Environment

Runs on Windows (desktop) and Linux Mint (laptop).
- **Windows**: prepend MiKTeX to PATH before any render/compile command:
  ```powershell
  $env:Path = "C:\Users\haris\AppData\Local\Programs\MiKTeX\miktex\bin\x64;" + $env:Path
  ```
- **Linux Mint**: TeX Live via apt (`sudo apt install -y texlive-xetex texlive-latex-extra fonts-montserrat`); `xelatex` already on PATH. Nothing extra if it already renders.

Emails are plain text (`Subject:` line + body) - no HTML, no Playwright, no rendered email PDF.

## Deliverables & storage

- Email text -> `outreach/<date>-<target-slug>.txt` (date = `YYYY-MM-DD`). `outreach/` is the permanent outreach log.
- CV PDF (Mode A) -> `output/CV-Cold-<target-slug>-<date>.pdf`; Mode B reuses the already-rendered CV PDF from `output/`.
- Working files (`build/resume-<target>.json`, notes) -> `build/` (scratch, safe to delete).

## Research step (bounded; both modes)

Do this before writing anything; keep it to a few focused fetches so it does not balloon.

1. **Classify the target**: professor / research group vs company. Note the domain (RL, CV, LLM, software, ...) and where your profile could plausibly contribute.
2. **Read their site**: the **People/Team** page (find a named contact - professor / group lead / HR recruiter), **Publications & Projects** (their recent or flagship work), and **Join / Open positions / Open theses** (how they actually recruit - PhD slots, HiWi, student jobs).
3. **Find a named contact.** Use the real name + title (e.g. "Dr. Jane Meyer", "Prof. Dr. ..."). If no name is discoverable, use a functional address ("Hi [Company] Talent Team", "Dear Dr. Meyer and the [Group] Team") - never "Dear Sir/Madam" or "To whom it may concern" (flagged).
4. **Capture 2-4 citable bridge points** - a paper, project, tool, or a stated need in their open positions that maps to a concrete fact in `user/cv.md`. These are your email's hook and proof.
5. Job posting URLs given as a *lead* for Mode A: extract the JD keywords as bonus signal for the CV (the email is still a cold intro, not a portal application).

Report the chosen contact (named or functional) and the bridge points briefly.

## CV rules (Mode A only)

- `meta.archetype` from `user/archetypes.md` best matching the target domain; `meta.headerTitle` from `preferences.title_options`; `meta.companyName: "Generic"`; `meta.jdLanguage: "en"` (unless the group's page is clearly non-English and you re-check with the user); `meta.paperFormat: "a4"`.
- `meta.keywords`: 15-20 honest terms drawn from the research that trace to specific lines in `user/cv.md`. There is no JD forcing coverage - quality over quantity; missing is fine, injecting is not.
- Write `build/resume-<target>.json` per `prompts/pdf.md` + `schemas/resume.schema.json`: summary copied verbatim from `professional_summaries` in `user/profile.yml` for the chosen `meta.headerTitle` (no bold, no rewording); bullets >=60 chars, >=2 `**bold**` per job and per project; never `truth_constraints.do_not_claim`; never invent.
- Optional sanity: write `build/resume-<target>-keywords.json` as `{"keywords":[...]}` (from the above), run `node scripts/keyword-coverage.mjs --resume build/resume-<target>.json --keywords build/resume-<target>-keywords.json --cv user/cv.md`, expect ~100% / ~0 injected; clean up the temp file.

## Rendering CV (Mode A)

```
node scripts/render-latex.mjs --resume build/resume-<target>.json --out build/resume-<target>.tex
node scripts/compile-pdf.mjs build/resume-<target>.tex "output/CV-Cold-<target>-<date>.pdf"
```

The template `templates/cv-template.tex` is LOCKED; static sections (header/contact, Education, Skills, Further Qualifications) are hardcoded, dynamic parts come from the JSON.

## Email rules (STRICT - anti-AI / anti-cliché)

Follow `prompts/shared.md` + `prompts/cover-letter.md` spirit:

- **Length: <=300 words (Mode B: <=200).** To the point. 250-300 words is the sweet spot for Mode A.
- Plain text: `Subject:` line first, then a blank line, then the body. No markdown bullets/link-markdown in the body (URLs as plain text are fine), no emojis.
- No em dash (`—`) or en dash (`–`); no smart quotes.
- Never mention the tooling, pipeline, or AI agent used to produce the email/CV (no "generated this", no resume pipeline, no opencode).
- Never reference projects/tools not present in `user/cv.md` / `user/profile.yml`. Never claim anything on `truth_constraints.do_not_claim`. Never imply current employment — refer to the most recent role in `user/cv.md` as "most recent work".
- Be specific: cite the actual paper/project/need you found. No generic flattery; never open with cliches ("I hope this email finds you well", "I am writing to express my interest", "I would love the opportunity", "passionate about", "cutting-edge", ...). The validator blocks these.
- English only (matches `preferences.language`).

## Mode A email structure (~250-300 words)

1. **Greeting + hook** (1-2 sentences): address the named contact, open directly with *their* work ("Your recent work on X / Your group's Y project caught my attention because...").
2. **Who you are** (2-3 sentences): degree, grade, research experience, publication status, and domains — all drawn verbatim from `user/cv.md` and tied to *their* domain. Never restate these from memory; if the CV does not say it, do not claim it.
3. **Bridge** (2-3 sentences): 2-4 concrete overlaps between their work/open need and your `user/cv.md` facts (papers, code, thesis, bank-grade engineering skill if relevant).
4. **The ask + close** (2-3 sentences): research groups/professors - do they have openings for research assistants, PhD positions, or working-student (HiWi) roles? Companies - introduce yourself with CV attached and state the kind of role you'd fit. Mention the attached PDF, note you are in Saarbruecken (or open to relocation if true), give GitHub/LinkedIn, sign with full name. Short close ("Thanks for your time." or similar - no long robotic closers).

## Mode B workflow (<=200 words)

1. `node scripts/state.mjs` to confirm the current application (company/role) and locate the newest CV PDF + the run's `build/resume.json` + `build/jd.txt`.
2. Research step - lighter edition: find a named HR contact / hiring manager for that company via their site/LinkedIn.
3. Write a short email to that person (or "Talent Team" fallback): you applied through their portal for <role> (reference the posting), one or two honest lines why you are a strong fit (drawn from `build/jd.txt` + `build/resume.json`), CV PDF attached (reuse the existing output file - do NOT regenerate), optionally mention you're local to Saarbruecken/germany. No fluff.
4. Save to `outreach/<date>-<company-slug>-<role-slug>-followup.txt`.

## Validation (always)

```
node scripts/validate-cold-email.mjs "outreach/<file>.txt"          # Mode A (max 300)
node scripts/validate-cold-email.mjs "outreach/<file>.txt" --max 200  # Mode B
```

Must pass: word count, `Subject:` present, CV attachment referenced, no em/en dash, no smart quotes, no emoji, no blocklisted/AI-sounding phrases. Fix any errors before reporting.

## Terminal Etiquette

- Keep replies short: report the `outreach/` email path, the CV PDF path (Mode A) or reused PDF (Mode B), and whether the contact is named or functional.
- Do not narrate tool calls or dump research notes.
- `outreach/` is gitignored, so emails are local-only; keep them as the outreach log and do not rely on git diffs for review.

## Gotchas

- Mode A CVs are not archived in `archive/` (not applications). They live in `output/` + the outreach log in `outreach/`.
- If `build/` was cleaned between an application and its follow-up, do not guess - ask the user which application the follow-up is for, or read the matching `archive/<id>/` record if they confirm.
- Never fabricate a contact name: if you cannot verify a person, use the functional-address fallback and say so.
- No enrollment claims, no current-employment claims - ground all framing in `user/cv.md` + `user/profile.yml`.