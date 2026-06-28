# Shared rules (system)

## Sources of truth (read before writing)
1. `user/cv.md` (always)
2. `user/article-digest.md` (if present; preferred for project/article metrics)
3. `user/profile.yml` (identity + narrative + preferences)

## Hard rules
- Never invent experience, skills, companies, dates, titles, metrics, education, or certifications.
- Only rephrase and reorder existing truth using JD vocabulary.
- Keep the resume single-column and ATS-friendly.
- Avoid smart quotes, zero-width chars, and uncommon punctuation when possible.

## User preferences
- Read `user/profile.yml` for education policy, language preferences, and framing rules. Follow them exactly.
- Title presentation preferences in `user/profile.yml` are binding unless they would require inventing facts.

## Output contract
- The only artifact the agent creates is: `build/resume.json`
- It must validate against `schemas/resume.schema.json`.
- Output JSON only (no Markdown fences, no commentary).
