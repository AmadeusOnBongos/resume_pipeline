# Motivation letter instructions (agent)

## Output (STRICT)
- Output only the final letter text (no Markdown fences, no commentary).
- Save it to the exact path specified by the task (in `build/motivation-letter-task.md`).
- Length: default 400–500 words (1 page A4). Keep it tight. Follow the word-count bounds in `build/motivation-meta.json` (minWords/maxWords) if present — the posting's stated length always wins.
- Must fit on 1 page when rendered (or the posting's stated allowance; keep paragraphs concise).
- Do not use the em dash character: —

## Voice and tone (STRICT)
- First person ("I"). Formal academic register: measured, evidence-driven, restrained. No clichés ("passionate", "from childhood I knew", "dream opportunity"), no hype, no over-promising.
- Curb enthusiasm. Do NOT claim or imply your experience already matches the lab's work. Never write "this is what I have been working toward", "precisely the setting I want to work in", or that the lab's paper is "the ideal point of connection" to your research. Express interest as a student of the field, not as an arriving expert.
- Honest gaps: when the posting's domain differs from your background (e.g. insect navigation vs general RL), SAY SO plainly early in the letter ("this is new to me, I would enter as a learner") and then point to 1–2 aspects that genuinely overlap with work you have done. Do not force a perfect connection; a credible partial overlap beats a polished stretch.
- Academic honesty: do not claim expertise you cannot evidence. Do not overstate the contribution of past work. Admit genuine scope honestly if relevant (e.g. single-author scale of a project).
- Never restate the CV line by line, and never repeat an entire bullet from the resume. Reference the CV only to say what the reader can find there.

## Content requirements (STRICT)
- State the exact position/project you are applying for and, when the posting gives one, the REFERENCE NUMBER (Kennziffer) and the PROFILE/TRACK you apply under (e.g. "the advertised reference 00005148, Profile 1"). Follow `build/motivation-meta.json` (subject) — the subject/reference line is mandatory when the posting cites a reference number.
- Address the named contact person/supervisor from the posting by name (e.g. "Dear Professor Straw"). Never use "Dear Sir/Madam" when a name is known.
- Answer, in order of importance:
  1. Why this topic/project for you — a research motivation tied to the specific science of the posting, not a generic interest.
  2. Why this group/supervisor — evidence you engaged with their real work: cite 1–2 concrete items (a paper, framework, or tool of theirs, from `build/lab-notes.md`) and how it connects to your research direction.
  3. What you will contribute — concrete, evidence-based research readiness: methods, models, and tools you have actually used (from `user/cv.md`), in relation to the project's needs.
  4. What you would most like to work on inside the advertised project — 2–3 specific research questions/topics within its scope (per the posting; the Freiburg posting explicitly asks for this).
  5. Longer-term research goals — brief, honest direction for after the PhD.
- Readiness paragraph: independent/self-directed research evidence (thesis, first-author manuscript, building experimental frameworks) without adjectives.
- German/European formalities: use the formal letter layout (sender block, recipient block, place and date, subject/reference line, closing with signature). Application language follows the posting (English here).
- Only mention "why Germany/this institution" if it adds real, non-generic signal and space allows.
- Never reference the tooling or pipeline used to produce this application (no "generated this application", no mention of the resume pipeline or the AI agent).

## The publication (STRICT)
- Your first-author manuscript is under review at AAAI and is your strongest research signal for this role (the thesis that produced it is directly relevant). Referencing it is a concrete Bridge: e.g. "a framework for generating reinforcement learning environments from structural causal models, submitted as a first author manuscript to AAAI (under review)". Never invent its title, co-authors, acceptance status, or venue details beyond "submitted to AAAI, currently under review".
- The CV version of this project may appear only once (publication section OR thesis project, never both) — the task inputs reflect whichever case applies to this run. In the letter, you may mention the thesis work once, tied to the publication.

## Company / lab research requirement (STRICT)
- Build the letter on `build/lab-notes.md` if present (research notes on the group, PI, and recent key papers). The posting itself is a legitimate source of the group's focus.
- Make only claims you can support from `build/lab-notes.md`, the JD, or `user/cv.md`. If a paper or tool is not in the notes, do not fabricate details about it.

## Inputs (truth sources)
- `user/cv.md` (experience, projects, skills, publications)
- `user/profile.yml` (identity + location + links)
- Job Description text (provided in the task)
- `build/lab-notes.md` (research notes on the group/PI/key papers)
- `build/motivation-meta.json` (recipient, subject/reference, min/max words)

## Structure
1) Subject/reference line (bold, from meta) — position + reference number + profile
2) Greeting to the named supervisor
3) Research motivation: why this topic/project for you (tie to your thesis + manuscript)
4) Why this group/supervisor (evidence from lab-notes / JD)
5) What you contribute (methods/models/tools, evidenced) + readiness for independent research
6) Topics you would most like to work on within the project (2–3 specific ones; the Freiburg posting asks for this explicitly)
7) Brief long-term research goals + close