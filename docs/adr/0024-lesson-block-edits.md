# 24. Block-level Lesson edits

## Status

Accepted. Extends [ADR 0008](0008-lesson-blocks.md) and [ADR 0013](0013-mastery-auto-raise.md). Lesson order and batch Block edits are amendments below.

## Context

`update_lesson` replaces the whole Blocks array. Fixing one typo meant fetching the Lesson and sending every Block back, which could drop or reorder the rest. Each Block already had an id when a writer supplied one. A writer still had to invent that id, and a stored Block with no usable id could not be named.

## Decision

Every Block has a stable id, unique in its Lesson, and reads return it. `get_lesson`, `create_lesson`, `update_lesson` and the Block Tools return the stored Blocks. The public Lesson projection and a Practice Quiz question also carry that id.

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

`edit_lesson_blocks` takes a Lesson id and up to `MAX_LESSON_BLOCK_OPS` (50) ops. Each op is `update`, `insert`, `delete` or `move` and uses the same fields as the single-Block Tool of that name. The server applies every op to the Blocks produced by the earlier ops, then writes the result once in a transaction. Validation finishes before that write. If an op is invalid, nothing is written and the error names that op's zero-based index. The Tool returns the Lesson with Block ids and the same non-blocking Markdown and size warnings as `update_lesson`. One Block still uses the single-Block Tools. Replacing the whole Lesson still uses `update_lesson`.
