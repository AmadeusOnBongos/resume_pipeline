# Motivation letter instructions (agent)

## Output (STRICT)
- Output only the final letter text (no Markdown fences, no commentary).
- Save it to the exact path specified by the task (in `build/motivation-letter-task.md`).
- Length: default 400–500 words (1 page A4). Keep it tight. Follow the word-count bounds in `build/motivation-meta.json` (minWords/maxWords) if present — the posting's stated length always wins.
- Must fit on 1 page when rendered (or the posting's stated allowance; keep paragraphs concise).
- Do not use the em dash character: —
- Body only. Start the file at the greeting ("Dear Dr. ...") and end at the signature. Do NOT include a sender block, recipient block, date, or subject/reference line: `templates/motivation-letter-template.html` injects all of them from `build/motivation-meta.json` and `user/profile.yml`. Repeating them duplicates them in the PDF and inflates the word count.

## Voice and tone (STRICT)
- First person ("I"). Formal academic register: measured, evidence-driven, restrained. No clichés ("passionate", "from childhood I knew", "dream opportunity"), no hype, no over-promising.
- Curb enthusiasm. Do NOT claim or imply your experience already matches the lab's work. Never write "this is what I have been working toward", "precisely the setting I want to work in", or that the lab's paper is "the ideal point of connection" to your research. Express interest as a student of the field, not as an arriving expert.
- No destiny framing: do not present the project's exact research combination as your lifelong goal, or call it the intersection you have always wanted to work at. It is fine to say you are still shaping your direction and are broadly interested in the surrounding field.
- No checklist padding: do not add a separate "topics I would like to work on" paragraph unless the posting explicitly asks for research interests, a research proposal, or intended topics. A letter that has already covered fit, gaps, and contribution does not need a restated task list.
- Honest gaps: when the posting's domain differs from your background, say so plainly, but place it in its own paragraph after the motivation and group-fit paragraphs (typically the third or fourth), not in the opening sentence. Lead with why the topic and group interest you, then name the gap ("this is new to me, I would enter as a learner") and point to 1–2 aspects that genuinely overlap with work you have done. Never open with what you lack. Do not force a perfect connection; a credible partial overlap beats a polished stretch.
- Academic honesty: do not claim expertise you cannot evidence. Do not overstate the contribution of past work. Admit genuine scope honestly if relevant (e.g. single-author scale of a project).
- Never restate the CV line by line, and never repeat an entire bullet from the resume. Reference the CV only to say what the reader can find there.

## Content requirements (STRICT)
- State the exact position/project, and when the posting gives one its REFERENCE NUMBER and the PROFILE/TRACK you apply under, in `build/motivation-meta.json` (`subject`), which the template prints as the subject line. The subject line is mandatory when the posting cites a reference number; do not repeat it in the body.
- Address the named contact person/supervisor from the posting by name. Never use "Dear Sir/Madam" when a name is known.
- Answer, in order of importance:
  1. Why this topic/project for you — a research motivation tied to the specific science of the posting, not a generic interest.
  2. Why this group/supervisor — evidence you engaged with their real work: cite 1–2 concrete items (a paper, framework, or tool of theirs, from `build/lab-notes.md`) and how it connects to your research direction.
  3. What you will contribute — concrete, evidence-based research readiness: methods, models, and tools you have actually used (from `user/cv.md`), in relation to the project's needs.
  4. Research interests inside the project — include 2–3 specific questions ONLY when the posting explicitly asks for research interests, a research proposal, or intended topics. Otherwise omit this paragraph entirely; do not restate the project's task list or turn it into a checklist. When included, at least one item must go beyond the JD wording and name a genuine question, tension, or uncertainty you would want to investigate.
  5. Longer-term direction — one short, honest sentence. Express broad research interests (which may include areas outside the project) rather than mirroring the project's exact intersection. If the posting offers a PhD, say you would be glad to discuss it; never claim this project is the precise intersection you have always wanted or that it has been your long-term plan.
- Readiness paragraph: independent/self-directed research evidence (thesis, first-author manuscript, building experimental frameworks) without adjectives.
- Formal layout: the template supplies the header (sender block, recipient block, place and date, subject/reference line); your text is the body only and closes with the signature. Letter language follows the posting's stated language, defaulting to `preferences.language` in `user/profile.yml`.
- Only mention "why Germany/this institution" if it adds real, non-generic signal and space allows.
- The candidate's own Agentic Resume & Cover Letter Pipeline may be mentioned as a genuine project when relevant (e.g. AI-assisted workflows, developer tooling, automation), but never imply that this pipeline or an AI agent produced the present application.

## The publication (STRICT)
- Take every publication fact (title, status, URL) verbatim from `user/cv.md`. Never restate one from memory or from a previous application, and never invent a venue or acceptance status.
- When `user/cv.md` lists a first-author manuscript (e.g. being prepared for publication), it is usually the strongest research signal and ties directly to the degree project that produced it — reference it concretely, naming the actual contribution rather than venue prestige. If the CV lists no publication for this run, do not introduce one.
- The CV version of this work may appear only once (publication section OR project, never both) — the task inputs reflect whichever case applies to this run. In the letter, you may mention the underlying work once.

## Company / lab research requirement (STRICT)
- Build the letter on `build/lab-notes.md` if present (research notes on the group, PI, and recent key papers). The posting itself is a legitimate source of the group's focus.
- Make only claims you can support from `build/lab-notes.md`, the JD, or `user/cv.md`. If a paper or tool is not in the notes, do not fabricate details about it.

## Inputs (truth sources)
- `user/cv.md` (experience, projects, skills, publications)
- `user/profile.yml` (identity + location + links)
- Job Description text (provided in the task)
- `build/lab-notes.md` (research notes on the group/PI/key papers)
- `build/motivation-meta.json` (recipient, subject/reference, min/max words)

## Structure (body only; the header is injected by the template)
1) Greeting to the named supervisor
2) Research motivation: why this topic/project for you (tie to your thesis + manuscript)
3) Why this group/supervisor (evidence from lab-notes / JD)
4) Honest gap + genuine overlap (only when the domain differs; placed after motivation and fit, not in the opening)
5) What you contribute (methods/models/tools, evidenced) + readiness for independent research
6) Research interests inside the project (2–3 specific ones; ONLY if the posting explicitly asks for research interests, a proposal, or intended topics, otherwise omit this paragraph)
7) Brief long-term direction (broad interests, PhD openness if offered) + close