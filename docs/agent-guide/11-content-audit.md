---
id: content-audit
title: Run a Content Audit
order: 11
skillDescription: Audit an owned Track before opening it by invitation, or recheck Blocks after an author edits them.
---

# Run a Content Audit

1. Read the original Lessons with `get_track_content`. Follow every `nextCursor`. Keep each Lesson ID and revision and each Block ID and hash with the content you inspected. Use `get_track_audit` for current results by Lesson and `list_audit_runs` for the Track’s history.
2. Call `start_audit_run` with the Track UUID as `trackId`. Inspect the facts, code, unnecessary prose and missing explanations in each Block. Check factual claims against the Track’s sources, trace the examples and verify the Quiz answers against what the Lesson teaches.
3. Call `record_block_audits` with the returned `runId` and an `audits` array. Each entry needs `lessonId`, `blockId`, the inspected `hash` and a `level`. Use `green` for a Block ready for learners, `yellow` for a targeted correction and `red` for a material error or omission. For yellow and red, choose the most important `category` from `facts`, `code`, `fluff` and `gaps`. Write a concrete correction in `comment`. Record a Block once per run. If a hash changed, reread the Block and inspect its new content before retrying the rejected batch.
4. Call `finish_audit_run` with `runId`. Fix yellow and red Blocks using `edit_lesson_blocks` with the original Lesson revision. For a whole-Block replacement, omit the read-only `hash` and `audit` fields from the edit payload. Preview each edit with `dryRun: true`. Tell the author how many answers will become outdated if a Quiz question changes. The write returns the count again.
5. Read the changed Blocks and audit them in a new run. Repeat until `get_track_audit` shows green for every current Block. Report any remaining problems if a correction needs the author’s input. Before opening by invitation, verify the Track has at least one Lesson and resolve errors from `check_track`. Change visibility only at the author’s explicit request.
