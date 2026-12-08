---
name: batch-applications
description: Prepare tailored CVs and cover or motivation letters for an ordered list of job URLs in job-links.txt, with dated output bundles and per-item success/failure logs. Use ONLY when the user asks to batch-process job links.
---

# Batch Applications

Run the entire input list without waiting for user answers. The agent fetches, assesses, and drafts each application using the relevant single-job skill; `scripts/batch-applications.mjs` handles bookkeeping and bundling, not AI drafting. Process jobs sequentially because the pipeline shares `build/` scratch.

## 1. Start once

1. Run `node scripts/state.mjs`. Read the requested input file (default `job-links.txt` at the repository root). One HTTP(S) URL per non-empty, non-comment line; whitespace and lines starting with `#` are ignored. Preserve duplicates and input order. Do not edit the list. If absent or empty, report that and stop without creating a run folder.
2. Read `user/cv.md`, `user/profile.yml`, and `user/article-digest.md` when present. These are the only candidate truth sources; never open past applications or `archive/`.
3. Run `node scripts/batch-applications.mjs preflight`. It checks XeLaTeX, Node dependencies, and a real Playwright Chromium launch, keeping scratch under `build/`. If shared prerequisites fail, report the failure before processing jobs. Do not install dependencies, change permissions, or request interactive approval during a batch.
4. Run `node scripts/batch-applications.mjs init --input "job-links.txt"` (substitute a user-specified repository-local list when given). Remember the returned `run` path, e.g. `output/2026-12-08`. It reserves a new dated folder, using `-2`, `-3`, etc. for subsequent runs that day, and snapshots all inputs in `batch-results.json`. Invalid URL lines are logged as failed rather than stopping the list.
5. Keep `batch-results.json` and `batch-log.md` in that run folder. They are the durable structured/readable logs and survive `clean:build`. Never keep the only batch progress record in `build/`. To recover after interruption or context compaction, use `node scripts/batch-applications.mjs status --run "<run>"` and continue with the first pending item; do not call `init` again for that same run.

## 2. Route each pending item

Fetch the posting and classify its actual content:

| Posting / user instruction | Skill | Expected documents | Explicit Phase 2 command |
| --- | --- | --- | --- |
| Academic PhD, postdoc, researcher, RA, research-group student role, or explicitly requests a motivation letter | `academic-application` | CV + motivation letter | `node scripts/run.mjs --continue --motivation --quiet` |
| Industry, including optional or unmentioned cover letter | `apply-to-job` | CV + cover letter | `node scripts/run.mjs --continue --cover-letter --quiet` |
| User explicitly requests CV-only, or posting expressly forbids letters (including an academic posting with that instruction) | `cv-only` | CV only | `node scripts/run.mjs --continue --skip-cover-letter --quiet` |

CV-only is an explicit exception, not the default when a letter is optional. A portal that only has a CV field still gets an optional prepared letter; explain that it may not be uploadable. Record whether the letter is required, optional, or unmentioned. Never describe an optional letter as required by the employer.

Load the selected skill and follow its full process: JD capture, company/lab research when specified, prompt reading, truthful drafting, rendering, validation, and stage-end archive. Pass `--quiet` on every Phase 1 and Phase 2 invocation. On Windows, prepend the documented MiKTeX directory to PATH for render commands.

**Batch overrides:** If a single-job skill says to ask for pasted JD text, ask for clarification, offer to continue, or install a browser/dependency, do not stop the batch for that. Apply the bounded recovery policy below and log the unresolved item instead. Never issue an optional permission-gated shell command mid-batch. Use dedicated Read/Glob/Grep/Edit tools and the approved `node scripts/...` commands; use this helper for folders, PDF copies, and logs, not PowerShell `Copy-Item` or ad hoc shell utilities.

## 3. Assess eligibility without turning skill gaps into rejections

- Distinguish an explicit blocking condition (e.g. mandatory German beyond the candidate's level, active-student enrollment, degree/certification, minimum experience duration, or a clearly mandatory qualification) from a stack preference, desired skill, or ordinary experience gap.
- A missing JD technology, including a forbidden-to-claim technology, does not by itself make the candidate ineligible. Omit unsupported claims, emphasize adjacent true experience, and log the gap. Do not interpret every sentence in a desired-profile list as a hard eligibility gate.
- If a genuinely mandatory condition is contradicted by or cannot be established from the truth sources, reassess the exact posting wording once. If unresolved, fail with the quoted condition and evidence gap. Never invent qualifications.
- A German-language posting alone is not a language failure. Follow the candidate's English-output policy; only an explicit incompatible language requirement is a blocker.
- If classification remains genuinely ambiguous after one reassessment, fail rather than guess.

## 4. Draft for completeness, then fit to two pages

Before writing JSON, make `build/selection-notes.md`: assess every role and relevant project against the JD, list intended inclusions, and explain significant omissions. Follow the profile's `role_selection`; there is no three-role limit. Include all core roles and matching conditional roles in the initial draft. Rank less relevant conditional roles for possible overflow removal.

Use 2–3 distinct, relevant projects. Two is a starting point, not a cap: consider a third if it adds useful evidence and fits. A thesis project may add technical details beyond a research-role bullet; mention its exact manuscript status when included. Publication visibility/dedup rules still apply. For AI education/multimodal postings, explicitly assess both research-assistant roles, the thesis, tutoring, and the conversational assistant instead of omitting research experience automatically.

Read `build/agent-task.md` fully. Save the original fetched JD faithfully in `build/jd.txt`; do not replace it with a selective summary that changes requirements or keyword selection. Draft the full relevant content before fitting. Keep the two-page limit and space-saving sequence: conditional roles first, third project second, bullets last; check after each reduction and stop when it fits. The engine can perform the role/project drops itself; inspect its `auto-trimmed` result and final `build/resume.json`.

After the first successful CV render, inspect the actual PDF (including page 2) and compare it with selection notes. A two-page count alone is not a completeness check. If substantial usable space remains and a valuable omitted role or third project can fit, add the strongest omitted evidence and render once more. Log layout/space reasons for remaining significant omissions. Do not fill whitespace with irrelevant material or alter the locked template. This is one planned completeness pass, not an open-ended optimization loop.

Choose 15–20 honest JD terms before drafting and keep that list stable during the item. Do not swap difficult keywords for unrelated phrases to inflate coverage. Report coverage as selected-keyword coverage, not overall qualification; static template skills are not counted by the current checker. Unsupported JD requirements belong in gap notes, never in claims.

## 5. Bound recovery and continue

- Each blocking problem gets an initial attempt plus at most one focused recovery attempt. For fetch failures, try one sensible alternate source (e.g. the canonical employer posting). For an uncertain requirement/classification, reread the actual evidence once. For a failed render/validation, make one targeted correction, then fail if still blocked. Avoid repeated searches/retries or user questions.
- Normal stages (CV render, letter drafting/validation/render) are not retries. The deterministic page-fit reductions and one planned completeness pass above are normal layout work. If manual bullet condensation is needed after role/project drops, allow one correction and rerender; do not loop indefinitely.
- A missing-letter notice after the CV stage is expected: write/validate the letter and complete the letter stage. It is not success yet and is not a failure requiring a retry.
- Do not mark an item successful if a required document failed, even if a partial PDF was produced. Log the stage and reason; continue immediately with the next pending item.
- Keep same-company/role/date archive replacement and stage-completion archiving as documented in `AGENTS.md`; never manually edit or clean archive data.

## 6. Record immediately and bundle with the helper

For each pending item, write `build/batch-item-result.json` with the original 1-based `index`. Use the helper's snapshot index, including invalid/duplicate inputs. Do not put this file or other scratch outside `build/`.

Successful industry example (replace values with this item's actual outputs):

```json
{
  "index": 1,
  "status": "success",
  "workflow": "industry",
  "title": "Employer — Role",
  "cv": "output/CV-employer-role-YYYY-MM-DD.pdf",
  "letter": "output/Cover-Letter-employer-role-YYYY-MM-DD.pdf",
  "report": "build/report.json",
  "attempts": "Initial fetch and normal CV/letter stages; no recovery needed",
  "note": "Cover letter optional. Both documents validated and visually reviewed. Gaps: ... Submission checklist/deadline: ..."
}
```

For `academic`, use the corresponding `Motivation-Letter-...pdf` and include the actual posting's materials, submission route, reference and deadline. For `cv-only`, omit `letter` and state the explicit omission reason in `note`.

Failure example:

```json
{
  "index": 2,
  "status": "failed",
  "title": "Employer — Role (if known)",
  "reason": "Posting inaccessible: original fetch empty and canonical employer page also unavailable",
  "attempts": "2 fetch attempts; no documents bundled",
  "note": "Relevant submission facts if they were recoverable"
}
```

Then run:

```text
node scripts/batch-applications.mjs record --run "<run>" --result "build/batch-item-result.json"
```

This validates document-set presence, CV report/page limit, PDF signatures, and company/role/date filename pairing before copying. The helper does not replace factual/letter validation or visual review: only call success after the selected workflow's checks pass. It copies final PDFs, preserves sources, suffixes collisions, and updates the durable logs in input order. Failed items bundle no partial artifacts.

Record the result **before** cleaning the current scratch. Then run the next skill's state/cleanup steps, clean before writing the new JD/research notes, and continue; `clean:build` cannot remove the logs in `<run>`. If `record` itself fails, correct its metadata/path once; if unresolved, record a failed result instead of leaving later jobs unprocessed.

After all entries have terminal results:

```text
node scripts/batch-applications.mjs finish --run "<run>"
```

It refuses completion while pending entries remain. Report folder/log paths, success/failure totals, concrete failure reasons, and academic materials/deadlines concisely. No applications are submitted by this skill.
