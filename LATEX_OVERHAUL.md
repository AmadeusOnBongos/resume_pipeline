# LaTeX Resume Overhaul — Full Plan & Discussion

> **Status:** Deferred. We implemented the minimal rendering swap instead (JSON → LaTeX → PDF instead of JSON → HTML → PDF). This document captures the full overhaul idea for when we circle back.

## The Problem

The current pipeline generates resumes via AI (JSON → HTML → PDF via Playwright). The output:
- Doesn't look great visually
- Isn't as readable as the original LaTeX template
- Per-job regeneration is expensive when most target roles are similar
- Keyword stuffing (50% of "covered" keywords were fabricated) adds noise, not signal

Meanwhile, the cover letter pipeline (which the user is happy with) stays untouched.

## Research on Keyword Stuffing

### What the data says (2025-2026 studies)

**Keyword matching matters, but "stuffing" does not:**
- Below 70% keyword match: callback rates are flat (~3.2%)
- 70-85%: rates jump to ~7.8%
- Above 85%: rates plateau at ~11.4%
- The critical threshold is 70% — above that, marginal gains are small
- Source: Jobloo, 500K applications, Q1-Q2 2026

**Natural integration beats stuffing:**
- Skills integrated naturally into bullets: 34% rejection rate
- Skills listed separately: 67% rejection rate
- 3%+ keyword density: 34% performance DECREASE
- Optimal density: 1.5-2.5%
- Source: EDLIGO (1000 resumes), MatchRate (10K scans)

**The "75% ATS auto-rejection" myth:**
- 92% of recruiters do NOT configure auto-rejection
- ATS ranks and sorts, doesn't silently discard
- The stat traces to a defunct 2013 startup (Preptel)
- Source: Enhancv (25 recruiters surveyed), ResumeAdapter

**Formatting matters:**
- Single-column resumes score 18 points higher than multi-column
- Clean LaTeX PDFs parse well on all major ATS platforms
- Source: ResumeAdapter (10K scans)

**Modern ATS uses semantic matching:**
- BERT/RoBERTa models understand that "managed" ≈ "led" ≈ "oversaw"
- Exact keyword stuffing is less important than natural integration
- Source: Resume2Vec (MDPI, 2025)

### What this means for us

The current pipeline's "ethical keyword injection" was actually fabricating 50% of keyword matches. The pipeline's coverage check was diagnostic only — no regeneration loop, no threshold-based retry. The keyword extraction (15-20 from JD) is genuinely useful, but the injection was not.

## The Full Overhaul Plan

### Architecture: 3 Master LaTeX Templates

Instead of per-job regeneration, create3 archetypal templates:

| Template | Title | Summary angle | Lead projects | Lead experience |
|---|---|---|---|---|
| `templates/cv-ai-research.tex` | AI RESEARCH ENGINEER | Causal RL, DFKI research, publication prep | Causally Enhanced Gymnasium, AlphaGo RL, Multi-Branch Re-ID | DFKI Neuro-Mech, DFKI IML, Tutor |
| `templates/cv-ai-engineer.tex` | AI ENGINEER | RL + CV + LLMs, production capability | Causally Enhanced Gymnasium, Conversational Tutor, Multi-Branch Re-ID | DFKI Neuro-Mech, DFKI Frontend, Techlogix |
| `templates/cv-fullstack.tex` | FULL-STACK SOFTWARE ENGINEER | Enterprise banking, React/TS, SE discipline | Conversational Tutor, DFKI Frontend project | Techlogix, DFKI Frontend, DFKI Neuro-Mech |

Each shares ~70% of content. Only title, summary, bullet ordering, and project selection differ.

### Two-Tier Truth System

| File | Purpose | What goes in |
|---|---|---|
| `user/cv.md` | Hard truth | Companies, dates, titles, metrics, specific project work |
| `user/skills.md` | Soft truth | Capabilities used but not documented as bullets (CSS, specific tools, etc.) |

Per-job edits draw from both files but never fabricate.

### Per-Job Workflow (Full Overhaul)

1. Fetch JD → save to `build/jd.txt`
2. Agent classifies archetype from JD keywords
3. Agent copies matching master template → `build/cv.tex`
4. Agent reads `user/cv.md` + `user/skills.md` as truth
5. Agent does light keyword matching:
   - Reword1-2 bullets to naturally include JD keywords
   - Pull relevant skills from `user/skills.md` if in JD
   - Never fabricate — only use what's in truth files
6. Agent compiles `build/cv.tex` → `output/CV-<company>-<role>-<date>.pdf`
7. Agent continues with cover letter pipeline (unchanged)

### What's Deprecated in Full Overhaul

- `build/resume.json` as the resume artifact
- Per-job full resume regeneration via AI
- HTML→PDF for resumes (Playwright still used for cover letters)
- The old "ethical keyword injection" (50% fabrication)
- The agent-task.md step for resumes (still used for cover letters)

## Doubts & Open Questions

### 1. Is this overkill?

The user's friend is using the same pipeline and landing interviews. The pipeline works. Maybe the issue is just the visual output quality, not the content generation.

**Counter-argument:** The per-job regeneration is wasteful when roles are similar. 3 master templates cover 90%+ of applications. But the current pipeline's keyword tailoring does add some value per-job.

### 2. Should keyword matching be manual or automated?

The full overhaul proposes manual keyword matching by the agent. This is simpler but less systematic. The current pipeline's automated extraction (15-20 keywords) is useful.

**Possible middle ground:** Keep automated keyword extraction, but use it as a diagnostic (coverage check) rather than driving injection.

### 3. The "I've done this but never wrote it down" problem

Sometimes JDs ask for things the candidate has done but never documented. The AI was "fabricating" but actually surfacing real skills.

**Solution:** The `user/skills.md` file (soft truth) captures these. But it requires the user to maintain it proactively.

### 4. LaTeX rendering complexity

Converting JSON → LaTeX is more complex than JSON → HTML because LaTeX has stricter syntax rules (special character escaping, environment nesting, etc.). The `render-latex.mjs` script needs careful handling.

## What We Implemented Instead (Minimal Change)

Swapped the rendering backend only:
- **Before:** `resume.json → render-html.mjs → resume.html → Playwright → PDF`
- **After:** `resume.json → render-latex.mjs → resume.tex → XeLaTeX → PDF`

Everything else stays the same: task file generation, keyword extraction, coverage checking, cover letter pipeline. Just better-looking output.

### Increment 2: Static-template resume (2026-08-04)

Pushed the template further toward the full overhaul:

- `templates/cv-template.tex` now **hardcodes** name, contact, Education, Skills, and Further Qualifications.
- `resume.json` now carries **only dynamic content**: `meta.roleTitle`, `summary`, `experience`, `projects` (2-3, ordered most relevant first).
- Placeholder delimiter switched from `{{KEY}}` to `[[KEY]]` to avoid LaTeX brace collisions (the old `\textbf{ {{NAME}} }` inserted stray spaces).
- Header/education/skills are no longer regenerated per job — the agent only tailors summary, bullets, and project selection.
- `schemas/resume.schema.json`, `scripts/run.mjs` validation, `prompts/pdf.md`, and `AGENTS.md` updated to match.

Still deferred from the full overhaul: 3 master archetype templates and `user/skills.md` soft-truth file.

## When to Revisit

Consider the full overhaul when:
- You're applying to many similar roles and per-job regeneration feels wasteful
- You want to simplify the workflow (no more JSON intermediate format)
- You're comfortable maintaining `user/skills.md` as a living document
- The minimal rendering swap is working well and you want to go further

---

*Last updated: 2026-07-19*
