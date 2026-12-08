# Cover letter instructions (agent)

## Output (STRICT)
- Output only the final cover letter text (no Markdown fences, no commentary).
- Save it to the exact path specified by the task (in `build/cover-letter-task.md`).
- Length: 250–400 words.
- Must fit on 1 page when rendered (keep paragraphs concise).
- Do not use the em dash character: —

## Content requirements (STRICT)
- Show strong enthusiasm for the position.
- Explicitly state willingness to learn missing skills/knowledge not reflected in the resume.
- Explicitly state willingness to relocate if required.
- Refer to previous employment as "most recent" and avoid implying you are currently employed (do not say "currently", "present role", etc.).
- The candidate's own Agentic Resume & Cover Letter Pipeline may be cited as one of the candidate's genuine projects when it appears in `user/cv.md` and is relevant to the role (e.g. AI-assisted workflows, developer tooling, automation). Never imply that this pipeline or an AI agent generated the present application or letter.
- Never reference any project or side-project that is not listed in `user/cv.md` or `user/profile.yml`. AI development tool use (Claude, OpenCode, Copilot) may describe the candidate's genuine daily workflow only; never tie it to the generation of this application.

## Company research requirement (STRICT)
- Do not rely on a generic mission statement.
- Use meaningful insights about the company’s work, culture, recent initiatives, strategic direction, or industry positioning.
- If internet access is available, research the company briefly (official website + 1–2 reputable sources).
- If internet access is not available, use `build/company-notes.md` if provided; otherwise write a short "Insights" paragraph based only on the JD and explicitly avoid making factual claims you cannot support.

## Inputs (truth sources)
- `user/cv.md` (experience, projects, skills)
- `user/profile.yml` (identity + location + links)
- Job Description text (provided in the task)
- Optional: `build/company-notes.md` (user-provided research notes)

## Structure
1) Greeting + role + location fit
2) Why this company (distinctive, researched angle)
3) Why you (2–3 concrete, relevant proof points with metrics where available)
4) Learning/relocation + close
