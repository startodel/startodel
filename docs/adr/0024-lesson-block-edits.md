# 24. Block-level Lesson edits

## Status

Accepted. Extends [ADR 0008](0008-lesson-blocks.md) and [ADR 0013](0013-mastery-auto-raise.md). Lesson order and batch Block edits are amendments below. [ADR 0055](0055-optional-exercise-practice.md) restricts the Exercise fields returned by Lesson reads, previews and writes.

## Context

`update_lesson` replaces the whole Blocks array. Fixing one typo meant fetching the Lesson and sending every Block back, which could drop or reorder the rest. Each Block already had an id when a writer supplied one. A writer still had to invent that id, and a stored Block with no usable id could not be named.

## Decision

Every Block has a stable id, unique in its Lesson, and reads return it. `get_lesson`, `update_lesson` and the Block Tools return the stored Blocks. `create_lesson` returns those ids in its summary, and the Blocks when `includeBlocks` is true. The public Lesson projection and a Practice Quiz question also carry that id.

`create_lesson` and `update_lesson` keep an id the writer sends. When the writer omits `id`, the server assigns a UUID. A migration assigns a deterministic id only where the stored id is missing or not 1–64 letters, digits, underscores or hyphens. That id is `b` plus 16 hex characters of `md5(lesson id || ':' || zero-based index)`, then `-2`, `-3` and so on when the Lesson already uses the first choice. A well-formed id is left unchanged.

Four Tools edit one Block and use the same Owner scope as `update_lesson`. A missing Lesson, a foreign Lesson and a missing block id are the same not-found result. The Block is validated with the same schema as one element of `update_lesson`. Other Blocks keep their order and content.

- `update_lesson_block` replaces the Block at `blockId` and stores that same id. A different id on the replacement is rejected.
- `insert_lesson_block` inserts after `afterBlockId`, or at the start when `afterBlockId` is omitted.
- `delete_lesson_block` removes one Block.
- `move_lesson_block` places the Block after `afterBlockId`, or at the start when `afterBlockId` is omitted. Moving a Block after itself does not change the order.

Lesson Progress is one read time per Lesson. These writes do not change it.

A Quiz Attempt stores the Lesson id and the Block id. Updating or moving a Block keeps that id, so the attempt still refers to it. Replacing a Quiz's questions does not rewrite or rescore attempts. Mastery still uses the latest attempt for that id. Inserting a Block assigns an id that has no attempts. Deleting a Quiz leaves its attempts stored and stops counting that id toward Mastery. Mastery is not lowered.

## Consequences

Use the Block Tools for a small fix. `update_lesson` remains the way to replace the whole Lesson. A full replacement that drops a Quiz id has the same Mastery effect as deleting that Quiz. Reusing an existing Quiz id keeps the attempts recorded for that id.

## Amendment — Lesson order inside a Topic

`create_lesson` accepts an optional `afterLessonId`. Omitting it, or passing `null`, appends the Lesson. `null` does not mean the first position: a client that sends JSON null keeps the previous append behavior. A Lesson id inserts the new Lesson immediately after that Lesson in the same Topic. A missing id, a Lesson in another Topic, and another Owner's Lesson are not found, and nothing is written.

`move_lesson` reorders one Lesson inside its Topic. Pass `afterLessonId` to place it after that Lesson, or omit `afterLessonId` to move it to the start, matching `move_lesson_block`. `null` is rejected. Moving a Lesson after itself does not change the order. The Lesson id, Blocks, Lesson Progress and Quiz Attempts stay. `list_lessons` returns each Lesson's zero-based `position`. A write that changes the order stores positions as a contiguous sequence from 0.

To put a new Lesson first, append it and call `move_lesson` with `afterLessonId` omitted.

## Amendment — Several Block edits in one call

`edit_lesson_blocks` takes a Lesson id and up to `MAX_LESSON_BLOCK_OPS` (50) ops. Each op is `update`, `insert`, `delete` or `move` and uses the same fields as the single-Block Tool of that name. The server applies every op to the Blocks produced by the earlier ops, then writes the result once in a transaction. Validation finishes before that write. If an op is invalid, nothing is written and the error names that op's zero-based index. The Tool returns a Lesson summary with ordered Block ids, per-op results and the same non-blocking Markdown and size warnings as `update_lesson`. Pass `includeBlocks: true` for the stored Blocks. One Block still uses the single-Block Tools. Replacing the whole Lesson still uses `update_lesson`.

## Amendment — Block ids are immutable on update

`update_lesson_block` and an `update` op store `blockId`. That id does not change. Omit `id` on the payload, or send the same `blockId`. A different id is rejected before anything is written. The error names the payload id and `blockId`. In `edit_lesson_blocks` it also names the zero-based op index, as other op errors do. The same rule applies when the write stores a Translation.

## Amendment — Delete a Lesson and move it to another Topic

`delete_lesson` removes one Lesson by `lessonId` or `id`. The composite foreign keys cascade that delete to the Lesson's Translations, Lesson Progress and Quiz Attempts. Other Lessons stay. Their positions are rewritten as a contiguous sequence from 0. Mastery is not lowered. When the Lessons and Quizzes that remain already meet a higher level, Mastery can rise. A Topic soft-lock open stays on the Topic. The Tool returns the deleted Lesson summary.

`move_lesson` accepts an optional `topicId` or `topicSlug`, and at most one of them, for another Topic owned by the same Owner. Omit both to reorder inside the current Topic. `afterLessonId` refers to a Lesson in the destination Topic. Omit it to place the Lesson first. A missing Topic, a foreign Topic and a missing `afterLessonId` are not found, and nothing is written. The Lesson id, Blocks and Translations stay. Lesson Progress and Quiz Attempts stay on that id.

A move does not increment the Lesson revision, inside a Topic or across Topics. [ADR 0026](0026-multilingual-tracks.md) increments a revision when the original text or Blocks change, and a move changes neither, so Translations stay current.

The destination Topic's original language must equal the Lesson's original language. A mismatch is rejected and nothing is written. A Lesson may already use a language other than its current Topic's when `create_lesson` set one. The check compares the Lesson with the destination, not the two Topics with each other.

The Lesson follows the destination Topic's readiness. A soft-lock open stays on the Topic it was recorded for. It is not copied or cleared. Moving a Lesson into a blocked Topic does not make that Lesson the study next step. Moving it back into a ready Topic does. Mastery can rise on either Topic when the move completes its evidence, and it is not lowered.

## Amendment — Compact Lesson summaries

`create_lesson`, `list_lessons`, `move_lesson` and `edit_lesson_blocks` return a summary by default: `id`, `title`, `topicSlug`, `position`, `blockCount`, `charCount`, `textChars`, `codeChars` and `updatedAt`, plus `language`, `revision` and `translation`. `charCount` equals `textChars`. `create_lesson` and `edit_lesson_blocks` also return `blockIds`. `edit_lesson_blocks` also returns per-op `results`: the zero-based index, the op and the Block id, including an id assigned to an insert. `list_lessons` also returns `readAt`. Pass `includeBlocks: true` for the stored Blocks. `get_lesson` remains the full read. `textChars` is the learner-facing text length from [ADR 0025](0025-track-content-checks.md), counted on the text of the requested language when a Translation supplies it. `codeChars` counts code in those same Blocks, including any translated Exercise solution. Markdown and size warnings stay on `create_lesson` and `edit_lesson_blocks` in both modes. `update_lesson` and the single-Block Tools still return the full Lesson.

## Amendment — Dry run and a hard limit

`edit_lesson_blocks`, `update_lesson_block`, `insert_lesson_block`, `delete_lesson_block` and `move_lesson_block` accept `dryRun: true`. The server applies the edit in the same transaction as a real write, reads the resulting Blocks, then rolls the transaction back. The preview uses the shared Lesson summary and adds `codeBlockCount` and the same size warnings as a saved Lesson. Block content stays out of that preview unless `edit_lesson_blocks` also sets `includeBlocks: true`. A dry run does not change the Lesson, its revision, `updatedAt` or Translations.

With `failOnWarning: true`, dry runs and writes use the same check. For each recommended limit in [ADR 0025](0025-track-content-checks.md), compare the Lesson before and after the entire edit in the requested language. Reject when the Block count, text length, code length or Code Block count increases and ends above its limit. The rejection uses the size-warning text for each such metric and stores nothing. A metric already above its limit may stay the same or shrink. The preview and the saved Lesson still report all current size warnings. Markdown warnings are advisory. By default, size warnings also allow the write.

A dry run of `edit_lesson_blocks` also returns, on each result, that Block's `textChars` and `codeChars` before the op, after the op, and the delta. The preview returns the Lesson totals before and after as `textCharsBefore`, `textCharsAfter`, `codeCharsBefore` and `codeCharsAfter`. A real write's results stay the index, the op and the Block id. An insert counts from zero. A delete counts down to zero. A move has a delta of zero.

## Amendment — Patch one path in a Block

`edit_lesson_blocks` accepts a `patch` op: `blockId` and `set`. `set` maps each path to a JSON value. A path is a dotted name with bracket indexes, such as `markdown` or `questions[1].options[2]`. Paths run in key order on a copy of the current Block. A later path sees earlier writes. The result is validated with the same Block schema and the same size limits as `update`. `id` and `type` cannot change. An array index must already exist, so a patch cannot add or remove a Quiz question or option. That still uses `update`. The result reports the same `blockId`.

A Translation `patch` changes learner-facing text on the presented Block, including text already stored in the Translation. Code and other structure stay with the original, as an `update` Translation does. `insert`, `delete` and `move` still reject a language other than the original.

## Amendment — Content write previews (2026-12-11)

`create_lesson`, `update_track`, `update_topic` and `move_lesson` accept `dryRun: true`, as do `update_lesson`, `edit_lesson_blocks` and all four single-Block edit Tools. A preview runs the write with its usual checks and rolls back the transaction. The response includes `dryRun: true` and shows the proposed content or position. Existing entities report their stored revision and `updatedAt`, so the same revision can guard the real write. A Lesson creation preview includes the usual size counts and warnings. Its generated ids are not reserved, and it omits the authoring hint until the Lesson is saved.

All of these Tools except `create_lesson` accept `expectedRevision`. Both a preview and a write compare it with the original entity under a row lock, including when writing a Translation. Read the Track, Topic or Lesson revision from `get_track_content`. A new Lesson has no revision to compare. Moving a Lesson checks for intervening content edits. Moves preserve the revision because they change only placement, so this check cannot detect another move.
