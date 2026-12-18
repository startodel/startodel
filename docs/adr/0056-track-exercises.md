# 56. Solve Track Exercises once on dedicated pages

## Status

Accepted. [#423](https://github.com/startodel/startodel/issues/423) completes step 5b after the operator confirmed both zero gates. Track Exercises are the only Exercise format. Installations with old Lesson or Translation content must follow the [upgrade runbook](../ops/migrate-legacy-exercises.md) before migration 0051. Steps 4 and 5a describe the previous release. Track Exercise Block Audits, the Invite Gate and the Track Flow Audit include Track Exercises as described below.

## Context

The Lesson panel leaves little room for the editor. A problem can draw on several Lessons, and a Lesson can belong to several Tracks. Embedding the Exercise in one Lesson forces every Track to offer it at the same point. The Practice Queue brings even solved problems back. See [the page proposal](https://github.com/startodel/startodel/issues/399#issuecomment-7744083970) and [progression in #399](https://github.com/startodel/startodel/issues/399#issuecomment-7744144064).

## Decision

This decision supersedes the Lesson placement, completion and scheduling rules for Exercises in [ADR 0055](0055-optional-exercise-practice.md).

### Track Exercises

Move Exercises out of Lessons. Store each **Track Exercise** in its own row under one original Track, with a stable UUID, a unique zero-based position within the Track and a JSONB body. Append by default. Reordering preserves identity. Reuse the [Exercise v2 schema](../../packages/core/src/content.ts) for the introduction, Statement, files, Checks, optional Steps, hints and solution files with their worked explanation.

Both lists below reference distinct Lesson IDs within the Track. Use [composite Owner keys](0011-composite-ownership.md) and reject changes that would leave a link outside the Track.

- `unlockedBy` requires at least one Lesson. Unlock when the learner has Lesson Progress marking **every** listed Lesson read. Mastery, Quiz results, Lesson numbers, Block positions and earlier Exercises have no bearing on access.
- `relatedLessons` defaults to `unlockedBy`. Show the titles as links back to the theory. Authors can link extra reading without adding prerequisites.

List Exercises in their own order on the Track. Show locked entries and the Lessons still to read. In both Session and MCP, require Track access and an unlocked Exercise for the learner to start, request help or submit work. Enforce both checks on the server. Read enrolled content through the [Enrollment reader](0044-enrollment-replaces-fork.md). Bind progress and Exercise Attempts to the authenticated learner through `forUser`.

### Solving once

Give each Exercise a page like the separate Quiz retake page. The introduction draws the learner into one problem, suggests an approach and shows the expected result. Follow it with the Statement and, for editable work, a full-size IDE built on [CodeMirror 6](0054-runnable-and-annotated-code-blocks.md). **Run tests** invokes the server Check with the existing [Runner](0053-code-runner-service.md) protections for Hidden Tests.

Keep each Hint as `{ tier, text }`. Safe Markdown in `text` lets authors interleave explanations and fenced code without introducing nested Blocks. Offer one Hint per available tier on demand. Point out an observation in `nudge`, explain the rule in `concept` and suggest the decisive change in `near-solution`. Hints leave the outcome unchanged.

Treat a single task as one Step. Until a Step passes, the learner can retry. Using the latest assessment would let a later failure undo a pass. Record the first terminal outcome per learner and Exercise ID atomically across Session and MCP.

- **Solved.** Close the Exercise as soon as every Step has passed on the current Block Hash. Take the first passing server Check for each `write`, `fix` or `predict` Step and the first `got-it` assessment by the learner or their agent against the rubric for `explain`. A prediction must match stdout exactly.
- **Solved with help.** On explicit request, reveal the solution even before a Check. Revealing any Step's solution closes the whole Exercise immediately. Count it separately so copying a revealed answer cannot earn a solve.

Both outcomes are final. Learners can reopen the page read-only to compare their work with the solution. Reject further submissions and reassessments. A delivery retry returns its saved result. Edits and later solution views preserve the outcome. Give a different problem a new ID.

In Track progress show **Solved** out of all Exercises and **Solved with help** separately. Counting Exercises toward Track completion would make optional work mandatory. Keep [completion and prerequisites](0035-unlock-on-completion.md), the Next Step and [Mastery](0013-mastery-auto-raise.md) independent of Exercises. Only Quizzes can raise Mastery to 2 automatically.

### Authoring and content changes

Provide Owner-only MCP Tools to create a Track Exercise, update its body, links or position and list Exercises in Track order. Validate the body and Lesson references on every write. Require executable Checks for `write` and `fix` so both can earn a pass. Keep the [v2 restrictions on private fields](0055-optional-exercise-practice.md#the-learners-agent).

Extend [`validate_exercise`](0055-optional-exercise-practice.md#author-validation) to accept a saved Exercise ID or an inline draft. Verify starters, solutions and examples with the author budget. For `explain`, check structure and rubric only. Neither path records an Exercise Attempt. Apply the same [Exercise quality bar](../agent-guide/references/exercise-quality.md) and static v2 warnings to Track Exercises and in-Lesson Blocks. In `check_track`, check Lesson references and report warnings by Exercise ID and Step without running Exercise tests.

Use an opaque server-keyed HMAC-SHA256 digest of the stored original body, including private fields and Step IDs, for Exercise audits. Exclude position, Lesson links and Translations. Unlike the learner version hash, this digest changes when a hidden key changes without disclosing the key, in line with [ADR 0060](0060-non-code-exercise-steps.md). Target the Block Audit by Exercise ID and require green on the current digest for the Invite Gate. Include the ordered keyed digests and both Lesson lists in the [Track Flow Audit](0049-subject-audits.md) so moving an Exercise requires rechecking the sequence alone. Rotating `NUXT_APP_SECRET` makes prior Exercise audits and Track Flow Audits with Exercises stale; Lesson Block audits and Track Flow Audits without Exercises stay valid. Existing Invite Tracks stay open.

Key [Translations](0026-multilingual-tracks.md) by Exercise ID and language. Translate learner-facing prose only. Preserve code, files, Step and Check IDs and Hint tiers. Fall back to the original on a hash mismatch.

## Consequences

Exercises never enter Review or repeat. Retire Later, Done for now and all scheduling, including the one-day interval after a solution view. Stop writes and delete existing Exercise entries from the Practice Queue, including those for unmigrated Blocks. Remove due Exercise counts and Practice Level. Preserve [Topic ReviewItems](0009-mastery-and-leitner-reviews.md), Practice Quizzes and earned Mastery.

Reject new in-Lesson Exercise Blocks in both formats, including replacements that reuse the ID of a different Block type. Allow the original Owner to edit, translate, move or delete existing Exercise Blocks and convert a Legacy Exercise to v2 under the same Block ID. A different task needs a new Track Exercise.

Keep rendering in-Lesson Exercise Blocks until the original Owner migrates them through [`migrate_lesson_exercises`](https://github.com/startodel/startodel/blob/f74d9b5f2891354adde553f1a1dc9b679646d3ee/docs/agent-guide/07-lessons-and-blocks.md#move-existing-exercise-v2-blocks-to-track-exercises). Require one `lessonId` and a boolean `dryRun`. With `dryRun: true`, preview all affected Tracks and conversions in a read-only snapshot. With `false`, lock the Lesson, Topic and destination Tracks and recompute positions. Use one transaction per Lesson so all destinations agree and the Lesson and its Translations advance once even when several Blocks move. Keep stale source revisions and Translation hashes stale. Report and skip Blocks that fail validation or have no destination Track. [Legacy Exercises](0055-optional-exercise-practice.md#legacy-exercise-migration) need conversion to v2 before this Tool will move them. [ADR 0058](0058-auto-migrate-legacy-exercises.md) migrates the legacy Blocks that remain, without that Owner step.

Append each eligible Exercise in source order to every Track containing the Lesson. Copy the body and Translations, set both `unlockedBy` and `relatedLessons` to the source Lesson ID alone and remove the Block in the same transaction. This preserves the task in every Track sharing the Lesson. Retries create no duplicates. No one edits Track content by hand.

Preserve Exercise Attempts, hashes and private review notes. Record the source Lesson and Block ID once per destination Track in `track_exercise_sources`, independently of editable Lesson links. Each destination references the learner’s [shared history](0031-exercise-attempts-and-review-enrollment.md) by that pair, including attempts without Track context. This keeps one answer, delivery ID and private review note per attempt and avoids inflating activity counts. Compute Solved for each learner and destination within the database. Apply the same Step rules as for new submissions, including server verification for executable work. Count partial passes toward later completion only at the matching Block Hash. Earlier solution views neither grant Solved with help nor prevent Solved because ADR 0055 allowed full credit after a reveal. New attempts belong to the Track Exercise.

Keep verification specific to each kind. [ADR 0060](0060-non-code-exercise-steps.md) defines the planned `answer` and `order` Steps and their server verification. Identity, unlocking and progression require no editor or runtime.

### Implementation PRs

1. Data model and MCP authoring landed, including Translation storage keyed by Exercise ID and language.
2. Learners can open `/exercises/{id}` from the Track. Session and MCP share the same access checks, Exercise Attempts and final outcomes. A delivery lock protects retries. After a run, the save rechecks access and the Block Hash under the same learner and Exercise lock as solution reveals and explanation assessments. A unique outcome row survives content edits. Track Exercise content uses the original language. Translation writes and fallback were separate follow-ups. Track Exercise Block Audits, the Invite Gate and Track Flow Audits are now implemented.
3. Migration 0048 removes all Exercise schedules, including those for unmigrated Blocks, and discards pending solution markers. The `solution_viewed` flag remains private in Exercise Attempt history. It has no effect on credit. Topic ReviewItems, review notes and Track Exercise outcomes remain intact.
4. Migration 0049 adds `track_exercise_sources`. The original Owner can preview and migrate one Lesson with `migrate_lesson_exercises`.
5. Retire in-Lesson Exercises in two stages.
   - **5a.** Reject new Exercise Blocks and direct authors to `create_track_exercise`. In `check_track`, report `exercise_block_not_migrated` for each v2 Block. Use the existing `exercise_legacy_format` warning for Legacy Exercises that need conversion first. Both warnings guide the Owner through a preview and migration by Lesson.
   - **5b.** Once no Exercise Blocks remain in stored Lessons, remove the in-Lesson card and the Exercise Block type.
