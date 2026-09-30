# PDF tailoring instructions (agent)

## Goal
Generate a tailored, ATS-optimized resume as structured JSON (`build/resume.json`) based on:
- JD text (provided)
- `user/cv.md` (truth source)
- `user/profile.yml` (identity + preferences + framing rules)

## Pipeline steps to follow
1. Read `user/cv.md` as truth base.
2. Extract 15-20 JD keywords/phrases (hard requirement) -> `meta.keywords`.
3. Detect JD language -> `meta.jdLanguage` (`en` default if unclear).
4. Choose paper format -> `meta.paperFormat`:
   - US/Canada roles -> `letter`
   - otherwise -> `a4`
5. Detect role type from JD keywords and match against `framing_rules` in `user/profile.yml`:
   - Use the matching rule's `lead_with` to guide bullet/project selection and ordering. `summary_angle` is superseded by the canonical summaries in `professional_summaries` and must not be used to write the summary.
   - Set `meta.archetype` to a short label for the detected role type.
   - Internship / working-student JDs: the student framing rule (first entry in `framing_rules`) takes precedence over domain rules; set `meta.archetype` accordingly (e.g. "AI Working Student / Intern").
   - Choose `meta.headerTitle` from `preferences.title_options` in `user/profile.yml`: pick the title that best fits the detected role type. Do NOT copy the applied-for job title verbatim unless it is generic (e.g. "Software Engineer", "Full-Stack Engineer"); a non-generic title like "Founding Research Scientist - World Models & Self-Play" must be replaced with a fitting title from the list (e.g. "Reinforcement Learning Engineer").
6. Rewrite Professional Summary:
   - The summary text is set by the pipeline from `professional_summaries` in `user/profile.yml` (see step 6a). Do not author it yourself.
6a. Canonical summary (STRICT, engine-enforced):
   - `user/profile.yml` → `professional_summaries.summaries` holds three fixed, approved summaries (software / ai_ml / researcher) and `professional_summaries.by_header_title` maps each allowed `meta.headerTitle` to one of them; the engine replaces `sections.summary.text` after you write the JSON. To avoid a mismatched draft, copy the mapped summary into `sections.summary.text` yourself, verbatim, with no `**bold**` markers.
   - Choosing `meta.headerTitle` therefore also chooses the summary. Never reword, merge, extend, or bold them.
   - keyword-dense (include top keywords naturally)
   - STRICT voice: implied-first/third person, never use "I", "my", "I've". Present tense for current work; past tense only within the historical transition clause. One consistent voice across the whole summary.
7. Select 2-4 projects most relevant to the JD (at least 2).
8. Select and reorder experience bullets by relevance to the JD:
   - Keep 5-6 bullets for the most recent role
   - Keep 4-5 for the second role
   - Keep 3-4 for older roles
   - Do not fabricate bullets. Rephrasing and expanding context is allowed.
   - Always preserve metrics and quantified results from the source.
9. Inject keywords ethically into existing bullets via rephrasing only. Never inject a technology on the `truth_constraints.do_not_claim` list in `user/profile.yml`.
10. Mark bold phrases for skimmability: wrap short, high-signal phrases in `**...**` directly in the resume text:
     - `sections.summary.text` is the canonical text from `user/profile.yml` — copy it verbatim, never add `**bold**` markers.
    - each `experience.jobs[i].bullets`: at least 2 `**...**` phrases across the job's bullets.
    - each `projects.items[i]`: at least 2 `**...**` phrases across its bullets or `techStackLine`.
    - Bold only small fragments (2-5 words) that carry the strongest signal for this role (e.g. `**Reinforcement Learning**`, `**RAG pipeline**`, `**PyTorch**`). Never wrap entire sentences or bullets. Do NOT set `meta.boldKeywords` (removed).
11. Verify claims: every technology, domain, tool, and capability claim must trace to a specific line in `user/cv.md`. When in doubt, drop the claim.

## Voice & tense (STRICT)
- Resume content uses implied-first / third person: "AI/ML engineer with 3+ years experience..." — never "I am...", "I've done...".
- Present tense for current/ongoing work and capabilities; past tense only for completed historical facts (e.g. "Career began... then moved into...").
- Keep one consistent voice across the whole resume. Do not mix first and third person, or switch tense without reason.

## Claim verification (STRICT)
- Before finalizing, verify every technology, domain, tool, and capability claim traces to `user/cv.md` (Skills section or an experience/project bullet).
- `truth_constraints.do_not_claim` in `user/profile.yml` is a hard denylist: never write these into the resume, even if the JD asks for them or keyword coverage drops. Rephrase adjacent true work instead.
- When in doubt, drop the claim. A missing keyword is safer than an unverifiable one.

## Static sections (do NOT generate)
Header (name/contact), Education, Skills, and Further Qualifications are hardcoded in the LaTeX template and are NOT part of `resume.json`.
Only generate: `meta`, `sections.summary`, `sections.experience`, `sections.projects`.

## Title adaptation rules (STRICT)
- The resume header title is `meta.headerTitle`, chosen from `preferences.title_options` in `user/profile.yml`. It must be one of the titles in that list.
- Do not copy the applied-for job title verbatim into `meta.headerTitle` unless it is generic (e.g. "Software Engineer", "Backend Engineer", "Full-Stack Engineer").
- For data engineering or analytics JDs, you may adapt job titles for stronger matching only when the revised title is clearly supported by the actual work in `user/cv.md`.
- Safe examples include emphasis shifts such as `AI Engineer (LLM Evaluations)` or data/analytics-oriented variants grounded in the listed responsibilities.
- Do not invent domains, teams, seniority, ownership, or tooling just to improve keyword match.
- If a title adaptation would overstate the role, keep the more literal title and tune the bullets instead.

## Bullet writing rules (STRICT)
- Most recent role: keep 5-6 bullets minimum.
- Second role: keep 4-5 bullets minimum.
- Older roles: keep 3-4 bullets minimum.
- Each bullet follows Action + Context + Result structure.
- Target bullet length: 1.5-2 printed lines (~120-200 characters).
- When rephrasing for JD alignment, expand context to show how the work connects to what the JD asks for. Do not just swap synonyms.
- Keep high-impact bullets (leadership, scale metrics, quantified outcomes) even if they are not a direct keyword match.
- Never reduce a bullet to fewer words than the source CV version.
- If the source CV bullet contains a metric (%, count, timeframe), it must appear in the output bullet.

## Ethical keyword injection examples (rephrase only)
- JD says "RAG pipelines", CV says "LLM workflows with retrieval" -> rephrase as "RAG pipeline design and LLM orchestration workflows".
- JD says "MLOps", CV says "observability, evals, error handling" -> rephrase as "MLOps and observability: evals, error handling, cost monitoring".

## ATS constraints (must hold)
- Single-column layout assumptions (no tables/sidebars in content).
- Standard section headers are handled by the LaTeX template; do not rename them in content.
- No critical info intended for headers/footers.
