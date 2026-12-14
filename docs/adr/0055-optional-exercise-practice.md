# 55. Optional Exercise practice and Exercise v2

## Status

Accepted. This decision is not implemented yet. Until the implementing PRs land, the code, the [glossary in `docs/CONTEXT.md`](../CONTEXT.md) and the [agent guide](../agent-guide/README.md) describe current behavior. Each implementing PR adds its terms to the glossary.

## Context

Today a self-assessment can earn Mastery 2 in a Topic without Quizzes. Verified practice can count just the Exercises an author selects. Neither tells learners which task to revisit or when. Stopping to solve one can interrupt a Lesson.

## Decision

Exercises are optional practice. Under [ADR 0035](0035-unlock-on-completion.md) a learner can already finish a Track with zero Exercises. Exercises never gate Lesson access, reading completion, Track completion or Mastery. Drop the requirement in [ADR 0008](0008-lesson-blocks.md) to include an Exercise in every Topic.

**Only Quiz evidence can raise Mastery to 2 automatically.** Require at least one Quiz and a passing latest Quiz Attempt on every current Quiz under [ADR 0013](0013-mastery-auto-raise.md). This supersedes the Exercise-only exception in [ADR 0031](0031-exercise-attempts-and-review-enrollment.md). Replace verified practice counts, statuses and selection by `requiredForPracticeCompletion` with a separate Practice Queue and Practice Level.

### In the Lesson

A card announces what to do, which Terms or Topic Objectives it reinforces and how many minutes to allow. **Solve** opens a side panel over the Lesson, or a full-height sheet on mobile. Closing it restores the same Block and scroll position. **Later** adds the step to the Practice Queue. Learners can skip both actions, keep reading and solve accessible steps at any time.

### Practice Queue and Practice Level

The **Practice Queue** schedules Exercise steps independently of ReviewItems. Keep one entry per Owner, Lesson and Block ID across Tracks. Start in box 0 on Later or the first assessment.

- Later makes a new step due now. Repeating Later preserves its schedule.
- A pass (`got-it`) advances one box up to 4. A failure (`partly` or `not-yet`) returns to box 0. Schedule from assessment using the resulting box's interval (1, 3, 7, 16 or 35 days) under [ADR 0009](0009-mastery-and-leitner-reviews.md). A first pass makes the step due in three days and a failure in one. Pending answers and delivery retries never move it.
- List due steps oldest first through the learner's current calendar day under [ADR 0039](0039-review-due-calendar-day.md). Keep passed steps scheduled. Exclude removed, inaccessible or changed steps from the queue and level. A new Block Hash starts fresh.

The **Practice Level** is the lowest box among the learner's queued steps for a Topic, including upcoming steps. A step in box 1 and another in box 3 give Practice Level 1. Show a text label separate from the [Mastery ring](0050-elevation-and-mastery.md). Omit the level for an empty queue. The dashboard shows a secondary link with the due practice count. Leave Review enrollment, Practice Quiz Re-asks, Review counts and the Next Step unchanged. [ADR 0036](0036-review-level-one-topics.md) · [ADR 0043](0043-practice-reask-and-question-variants.md) · [ADR 0040](0040-active-track-next-step.md)

Leave queue filters, reminder controls and the detailed panel layout to the implementing issue.

### Exercise v2

Give each Exercise one goal. Split larger tasks into steps, each a separate Exercise Block with its own stable ID, Checks and Exercise Attempts. Write the statement, files and Checks in separate fields. Keep tests out of the statement.

- `statement` contains a one-sentence `goal`, `requirements`, `examples` with `input` and `output`, `constraints` and `estimatedMinutes`.
- `files` is an array of `{ path, role, content }`. Only `starter` files are editable. Both `test` and `readonly` files are visible and read-only. Keep `solution` files behind explicit reveal. Store `hiddenTest` files only on the server. Exclude them from browser responses, public projections and Translations.
- Executable steps require at least one Check, a `runtime` ID such as `node-26` and the [Runner](0053-code-runner-service.md) harness variant `command: "test"`.
- A **Check** is one independently reported condition. Each entry in `checks` has a unique `id`, `title`, `visibility` (`visible` or `hidden`) and an `onFail` hint pointing to the concept without giving away the solution.
- Reveal `hints` one tier at a time, from nudge to concept to near-solution. Supply a worked `solution` with an explanation. Translate learner-facing prose only. Keep files, literal inputs and outputs, IDs and runtime settings in the original.

The first values of `kind` are `write` (implement), `fix`, `predict` and `explain`. Defer `fill` and `parsons`. A `predict` step checks the learner's text against the output of a visible read-only program. Use [ADR 0054](0054-runnable-and-annotated-code-blocks.md) for an unscored prediction while reading. For `explain`, supply a `rubric` of criteria. The learner's agent assesses the saved answer with `assess_exercise_attempt` and `agent_review` in place of executable Checks.

### Checking an answer

One **Check** button submits the answer. For executable steps the app sends the answer and stored tests to the Runner. Show program output. For each visible Check, show pass or fail and compare expected and actual values. For hidden Checks show only the title and, on failure, `onFail`.

Only the server assesses executable steps and sets `assessmentMethod: "test_execution"` and `serverVerified: true`. Require a complete Runner report for this answer and Block Hash with one result per expected Check ID. Record the Exercise Attempt as `got-it` if all pass or `not-yet` if any fail. An incomplete report leaves the attempt unassessed. Learners and agents cannot overwrite server results. Historical claims stay unverified.

For v2, allow explicit solution reveal after a pass or a configurable number of failures per Exercise (default 3). Count each failed Exercise Attempt on the current Block Hash once, including rubric failures. Revealing a solution never counts as a pass.

### Author validation

The MCP Tool `validate_exercise` dry-runs executable steps on the Runner. The starter must fail at least one Check, the solution must pass all Checks and its output for each example must match the statement. For `predict`, use an empty prediction as the starter. Return structured findings by field and Check ID without creating Exercise Attempts. Run only the structural and rubric checks for `explain`.

Extend [`check_track`](0025-track-content-checks.md) with advisory warnings `exercise_starter_passes_all_checks`, `exercise_solution_fails_checks`, `exercise_no_visible_check`, `exercise_without_examples`, `exercise_multiple_goals` and `exercise_hidden_test_leaks`. Apply prompt and fenced solution checks only to legacy Exercises. Retire the default `topic_without_exercise` warning. Authors can still request implementation practice checks with `checkWriteExercise`.

## Consequences

**Existing Topics without Quizzes lose the automatic path from Mastery 1 to 2.** Even if every Exercise is assessed as Got it, reading earns at most level 1. Further progress requires an external assessment with evidence through `set_mastery`, as for levels 3 and 4, or adding and passing Quizzes. Preserve earned Mastery and existing Review schedules. Add a `topic_without_quiz` warning in `check_track` for each Topic with Lessons and no Quiz.

Preserve Exercise Attempt storage and `submissionId` retries under ADR 0031. Keep the Owner, Lesson, Block ID, Track context, answer, Original Language Block Hash (`exerciseHash`) and `versionStatus` (`current`, `outdated` or `unknown`). Legacy Exercises still render `prompt`, `solution`, `starterCode`, `hints` and `kind`. They retain self-assessment and unlock the solution on first save. Accept and ignore `requiredForPracticeCompletion` until a separate agent-assisted migration removes it.

Add the v2 shape to the strict core Block schema. Store run results and the server verification flag on `exercise_attempts`. Give the Practice Queue table composite foreign keys for ownership under [ADR 0011](0011-composite-ownership.md) and [ADR 0044](0044-enrollment-replaces-fork.md). Include its rows in the exclusive progress reset checks of [ADR 0052](0052-track-progress-reset.md).

Update Lesson and assessment Tools. Replace verified practice in `get_progress` with Practice Level per Topic. Drop verified totals from [Author Analytics](0041-author-analytics.md) while retaining Exercises attempted and the Lesson breakdown. Test each new relationship with two Users and add two-User HTTP isolation tests for every new Tool. Extend [`UiExerciseWorkbench` and `UiTestRunner`](../design/PLANNED.md), add showcase specimens and update both Russian and English message catalogs.

When a feature changes what authors write, update Track authoring in `docs/agent-guide` and the `check_track` warnings in the same PR. Regenerate the guide and skills copies with `pnpm guide:build && pnpm skills:build`. This is required for every PR changing Block or Exercise fields, MCP Tools or learner-visible behavior.
