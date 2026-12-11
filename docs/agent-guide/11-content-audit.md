---
id: content-audit
title: Run a Content Audit
order: 11
skillDescription: Audit an owned Track before opening it by invitation, or recheck corrected Blocks, Track text, summaries and Terms.
---

# Run a Content Audit

1. Read the original Lessons with `get_track_content`. Follow every `nextCursor`. Keep each Lesson ID and revision, and each target ID and hash with the original text you inspected. Use `get_track_audit` for current results by Lesson and `list_audit_runs` for the Track’s history.
2. Call `start_audit_run` with the Track UUID as `trackId`. Inspect the facts, code, unnecessary prose and missing explanations in each Block. Compare the six beats with the Lesson contract. Check that each Code Block has an immediate line-by-line theory trace. Look for forward references in teaching text. Read the Audience line and check that the examples and explanations match that level. Verify factual claims against Track Sources, run or trace examples, and check Quiz answers and option feedback against the taught scenario.
3. Call `record_block_audits` with the returned `runId` and an `audits` array. Each entry needs `lessonId`, `blockId`, the inspected `hash` and a `level`. Use `green` for a Block ready for learners, `yellow` for a targeted correction and `red` for a material error or omission. For yellow and red, choose the most important `category` from `facts`, `code`, `fluff` and `gaps`. Write a concrete correction in `comment`. Record a Block once per run. If a hash changed, reread the Block and inspect its new content before retrying the rejected batch.
4. Inspect the Track title and description, each Topic title and summary, each Lesson summary and each Term’s name, aliases and definition. Batch subjects that have a hash in `get_track_content`. Call `record_subject_audits` with the same `runId` and an `audits` array. Copy the inspected hash into each entry’s `hash` field and apply the Block level and feedback rules. Select the hash and target by `kind`.
   - `track_text` with `trackId` and the Track’s `textHash` for its title and description.
   - `topic_summary` with `topicId` and the Topic’s `summaryHash` for its title and summary.
   - `lesson_summary` with `lessonId` and the Lesson’s `summaryHash` for its summary.
   - `lesson_term` with `lessonId` and `termId` and the Term’s `hash` for its name, aliases and definition.
5. Call `finish_audit_run` with `runId`. Fix yellow and red Blocks using `edit_lesson_blocks` with the original Lesson revision. Preview each Block edit with `dryRun: true`. Tell the author how many answers will become outdated if a Quiz question changes. Correct original Track or Topic text with `update_track` or `update_topic`. Pass that entity’s `revision` from `get_track_content` as `expectedRevision` on both the preview (`dryRun: true`) and the write. Translation writes check the same original revision. Use `update_lesson` for summaries and Terms. When replacing Terms, send the complete glossary with its stable Term IDs. Omit read-only audit fields from edits. These are `textHash` and `textAudit` on the Track, `summaryHash` and `summaryAudit` on Topics and Lessons, and `hash` and `audit` on individual Terms and Blocks.
6. Reread corrected content and audit it in a new run. In `get_track_audit`, `subjects` groups the Track, Topics and Lessons with their summaries and Terms. A subject with `checked: false` needs inspection even if its previous level was green. Continue until current findings are green or report what needs the author’s input. Subject findings are advisory. Opening by invitation requires at least one Lesson, passing publishing checks and green audits on every current Block. Change visibility only at the author’s explicit request.
