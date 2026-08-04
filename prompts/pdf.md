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
   - Use the matching rule's `lead_with` and `summary_angle` to guide summary rewriting and bullet selection.
   - Set `meta.archetype` to a short label for the detected role type.
   - Read `preferences.title_preferences` in `user/profile.yml` and follow them when choosing how to present role titles.
6. Rewrite Professional Summary:
   - keyword-dense (include top keywords naturally)
   - include an "exit narrative bridge" from `user/profile.yml`
7. Select 2-4 projects most relevant to the JD (at least 2).
8. Select and reorder experience bullets by relevance to the JD:
   - Keep 5-6 bullets for the most recent role
   - Keep 4-5 for the second role
   - Keep 3-4 for older roles
   - Do not fabricate bullets. Rephrasing and expanding context is allowed.
   - Always preserve metrics and quantified results from the source.
9. Inject keywords ethically into existing bullets via rephrasing only.

## Static sections (do NOT generate)
Header (name/contact), Education, Skills, and Further Qualifications are hardcoded in the LaTeX template and are NOT part of `resume.json`.
Only generate: `meta`, `sections.summary`, `sections.experience`, `sections.projects`.

## Title adaptation rules (STRICT)
- Use the preferred Mistral title from `user/profile.yml` when presenting the current Mistral role.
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
