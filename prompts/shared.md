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
- The rendered CV must fit within 2 A4 pages. The engine enforces this hard limit.
- If `sections.publications` is rendered (`meta.showPublications` true), never list the publication's source project in `sections.projects` (absolute rule).

## Content framing
- Experience bullets: what the candidate did, what they learned, and what they contributed to the role/project.
- Project bullets: technical details, challenges faced, and how they were overcome. A project may expand on work hinted at in experience, but must add technical depth rather than restating experience bullets.
- Space-saving order is strict: (1) drop less relevant roles, (2) drop the least relevant project (3 -> 2), (3) only then condense bullets. Stop as soon as the CV fits 2 pages.
- There is no three-role limit. Assess every role and relevant project before drafting; include the profile's core roles and matching conditional roles. Two projects is a starting point, not a reason to exclude a useful third that adds technical depth and fits.
- Do not pre-trim valuable experience merely because the CV must fit two pages. Render the substantive draft, then apply space-saving only if needed. The orchestrating workflow must review the PDF for significant omissions and usable space before finalizing.

## Truth boundary (STRICT)
- Every technology, domain, tool, and capability claim in generated content must trace to a specific line in `user/cv.md` (Skills section or an experience/project bullet). Rephrasing and reordering is allowed; introducing new capability is not.
- `truth_constraints.do_not_claim` in `user/profile.yml` is a hard denylist. Never write any of those technologies into the resume, even if the JD requires them or keyword coverage suffers. Compensate by rephrasing adjacent true work.
- Never reference any project, side-project, or tool that is not present in `user/cv.md` or `user/profile.yml`. If the candidate wants a project cited, it must be added to the user files first.
- The candidate's own Agentic Resume & Cover Letter Pipeline is a genuine project and may be referenced when it appears in `user/cv.md`; describe its engineering honestly and select it only when relevant (e.g. AI-assisted workflows, developer tooling, automation). Still never reference the tooling, pipeline, or AI agent as having produced the application at hand (no "generated this application", no "this document was written by the pipeline"), and never tie the workflow to authoring the current application. AI development tools (Claude, OpenCode, Copilot) may be described as part of the candidate's genuine daily workflow as evidenced in `user/cv.md`.
- When in doubt, drop the claim. A missing keyword is safer than an unverifiable one.

## User preferences
- Read `user/profile.yml` for education policy, language preferences, and framing rules. Follow them exactly.
- The resume header title (`meta.headerTitle`) must be one of `preferences.title_options` in `user/profile.yml`; never copy the applied-for job title verbatim unless it is generic.
- Title presentation preferences in `user/profile.yml` are binding unless they would require inventing facts.

## Output contract
- The only artifact the agent creates is: `build/resume.json`
- It must validate against `schemas/resume.schema.json`.
- Output JSON only (no Markdown fences, no commentary).
