---
name: cold-email
description: Research a company, research group, or professor and produce a tailored cold email (200-250 words, plain text) for outreach, attached to one of the existing generic CVs in generic/. Use when the user shares a link to a company, job posting, research group, or professor and wants to cold-email or reach out to them, ask a professor/group about openings (research assistant, PhD, HiWi/working student), or send a cold introduction with their CV. Load ONLY for outreach tasks, not for job applications (use apply-to-job or cv-only).
---

# Cold-Email Workflow

Produce research-backed outreach: research a company / research group / professor, write a 200-250-word plain-text email, and send it with an already-rendered generic CV from `generic/`. This skill never builds, renders, or archives a CV.

Pipeline truth lives in `user/cv.md` + `user/profile.yml`; shared rules in `prompts/shared.md`. All truth rules from the application pipeline apply here unchanged. Job applications (with a tailored CV) belong to `apply-to-job` / `cv-only` / `academic-application`, not here.

Emails are plain text (`Subject:` line + body) - no HTML, no PDF rendering.

## Deliverables & storage

- Email text -> `outreach/<date>-<target-slug>.txt` (date = `YYYY-MM-DD`). `outreach/` is the permanent outreach log.
- Attached CV: an existing `generic/<variant>.pdf`, reused as-is (never rebuilt in this skill).
- Working files (research notes) -> `build/` (scratch, safe to delete).

## Research step (bounded)

Do this before writing anything; keep it to a few focused fetches so it does not balloon.

1. **Classify the target**: professor / research group vs company. Note the domain (RL, CV, LLM, software, ...) - it also decides which generic CV to attach (see CV selection).
2. **Read their site**: the **People/Team** page (find a named contact - professor / group lead / HR recruiter), **Publications & Projects** (their recent or flagship work), and **Join / Open positions / Open theses** (how they actually recruit - PhD slots, HiWi, student jobs).
3. **Find a named contact.** Use the real name + title (e.g. "Dr. Jane Meyer", "Prof. Dr. ..."). If no name is discoverable, use a functional address ("Hi [Company] Talent Team", "Dear Dr. Meyer and the [Group] Team") - never "Dear Sir/Madam" or "To whom it may concern" (flagged).
4. **Capture 1-2 citable bridge points** - a paper, project, tool, or a stated need in their open positions that maps to a concrete fact in `user/cv.md`. The email argues exactly one connection, so anything beyond that is wasted research.
5. Job posting URLs given as a *lead*: extract context for the email only - it is still a cold intro, not a portal application.

Report the chosen contact (named or functional), the generic CV variant, and the bridge point briefly.

## CV selection (no CV generation)

- Attach exactly one already-rendered PDF:
  - `generic/ai-researcher.pdf` - research groups, PhD / RA / research-student targets.
  - `generic/ai-engineer.pdf` - ML/AI engineering roles.
  - `generic/software-engineer.pdf` - general software roles.
- Pick by target domain; if it is ambiguous, ask the user which variant to attach.
- Reuse the PDF byte-for-byte. Do not edit, re-render, or regenerate anything under `generic/` here - refreshing those CVs is the `generic-cv` skill's job.
- `generic/` is gitignored: report the attached path in chat instead of expecting a git diff.

## Email rules (STRICT - anti-AI / anti-cliché)

Follow `prompts/shared.md` + `prompts/cover-letter.md` spirit:

- **Length: 200-250 words.** Below 200 the email reads undercooked; above 250 nobody finishes it. Every sentence must earn its place; if it survives cutting, cut it. Short paragraphs - most cold-email readers stop after the first one.
- Plain text: `Subject:` line first, then a blank line, then the body. `Subject:` states the ask in <=12 words (role/ask + your name), no hype. No markdown bullets in the body (plain URLs are fine), no emojis.
- No em dash (`—`) or en dash (`–`); no smart quotes.
- The candidate's own Agentic Resume & Cover Letter Pipeline may be mentioned as a genuine project when relevant (e.g. AI-assisted workflows, developer tooling, automation), but never imply that this pipeline or an AI agent produced the present email.
- Never reference projects/tools not present in `user/cv.md` / `user/profile.yml`. Never claim anything on `truth_constraints.do_not_claim`. Never imply current employment - refer to the most recent role in `user/cv.md` as "most recent work".
- **No forced fit** (same rule the motivation letter follows): never claim their work mirrors yours, is "the closest match", "precisely the setting I want to work in", or "the ideal point of connection". A credible partial overlap beats a polished stretch; if their domain is genuinely outside your background, say so in one clause and point at what does overlap. Argue a reasonable fit - that is all a first email needs to do.
- Be specific: cite the actual paper/project/need you found. No generic flattery; never open with cliches ("I hope this email finds you well", "I am writing to express my interest", "I would love the opportunity", "passionate about", "cutting-edge", ...). The validator blocks these.
- English only (matches `preferences.language`).

## Email structure (~200-250 words)

1. **Who I am + why I am writing** (2-3 sentences): greeting to the named contact (or functional fallback), then immediately - your name, one truthful identity line from `user/cv.md` (domains you work in, any prior relation to the target such as being a former DFKI researcher), and what you are asking about (openings for research assistants / PhD / working-student roles, or the kind of role you would fit). Their work may appear here only as a short clause ("... after reading your group's work on X"), never as the opener. The reader must know who you are and what you want within the first sentence.
2. **What I have done + how I could be useful** (3-4 sentences): exactly ONE project from `user/cv.md` - what it is and what it does (e.g. a framework that generates RL environments from structural causal models, built for the Master's thesis, first-author manuscript being prepared for publication), then one sentence of honest connection to their group, then, when true, one sentence naming the gap (simulation vs hardware, domain outside your background: "I would enter that part of the field as a learner"). One real overlap is the whole argument; do not stack bridges. The attached CV carries the rest.
3. **Close** (1-2 sentences + sign-off): say the CV is attached, add a short forward-looking line, sign with your full name. Add Saarbruecken/relocation or a GitHub link when it is relevant to the target. "Looking forward to hearing from you." is acceptable, but vary the closer across emails (e.g. "I look forward to your reply.", "I hope to hear from you.", "Thanks for your time.") so no two outreach emails end identically.

## Validation (always)

```
node scripts/validate-cold-email.mjs "outreach/<file>.txt"
```

Must pass: word count (200-250), `Subject:` present, CV attachment referenced, no em/en dash, no smart quotes, no emoji, no blocklisted/AI-sounding phrases. Fix any errors before reporting.

## Terminal Etiquette

- Keep replies short: report the `outreach/` email path, the attached `generic/` CV path, and whether the contact is named or functional.
- Do not narrate tool calls or dump research notes.
- `outreach/` is gitignored, so emails are local-only; keep them as the outreach log and do not rely on git diffs for review.

## Gotchas

- This skill produces no PDFs and nothing in `archive/` or `output/` - the only artifact is the email text in `outreach/`.
- If `generic/` looks stale against `user/cv.md` (profile changed since the last refresh), tell the user and run the `generic-cv` skill before sending.
- Never fabricate a contact name: if you cannot verify a person, use the functional-address fallback and say so.
- No enrollment claims, no current-employment claims - ground all framing in `user/cv.md` + `user/profile.yml`.
