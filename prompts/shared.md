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

## Truth boundary (STRICT)
- Every technology, domain, tool, and capability claim in generated content must trace to a specific line in `user/cv.md` (Skills section or an experience/project bullet). Rephrasing and reordering is allowed; introducing new capability is not.
- `truth_constraints.do_not_claim` in `user/profile.yml` is a hard denylist. Never write any of those technologies into the resume, even if the JD requires them or keyword coverage suffers. Compensate by rephrasing adjacent true work.
- Never reference any project, side-project, or tool that is not present in `user/cv.md` or `user/profile.yml`. If the candidate wants a project cited, it must be added to the user files first.
- Never reference the tooling, pipeline, or AI agent used to produce the application itself (no "generated this application", no mention of the resume pipeline, opencode, or this workflow). AI development tools (Claude, OpenCode, Copilot) may only be described as part of the candidate's genuine daily workflow as evidenced in `user/cv.md`, never tied to the generation of the application.
- When in doubt, drop the claim. A missing keyword is safer than an unverifiable one.

## User preferences
- Read `user/profile.yml` for education policy, language preferences, and framing rules. Follow them exactly.
- The resume header title (`meta.headerTitle`) must be one of `preferences.title_options` in `user/profile.yml`; never copy the applied-for job title verbatim unless it is generic.
- Title presentation preferences in `user/profile.yml` are binding unless they would require inventing facts.

## Output contract
- The only artifact the agent creates is: `build/resume.json`
- It must validate against `schemas/resume.schema.json`.
- Output JSON only (no Markdown fences, no commentary).
