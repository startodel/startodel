# 55. Optional Exercise practice and Exercise v2

## Status

Accepted. The [Exercise v2 schema, projections and static warnings in #344](https://github.com/startodel/startodel/issues/344) have landed. The Session solution route accepts `x-startodel-step` for a Step and `x-startodel-hint` for one Hint tier instead of the solution. Only original Owner reads in MCP JSON include private fields. Server Check, verified Exercise Attempts, Session history and private solution views landed in [#345](https://github.com/startodel/startodel/issues/345). Author validation with `validate_exercise` landed in [#346](https://github.com/startodel/startodel/issues/346). The Practice Queue, Practice Level and Quiz-only automatic Mastery 2 landed in [#347](https://github.com/startodel/startodel/issues/347). The Lesson announcement card, read-only Solve panel, Later and Done for now landed in [#348](https://github.com/startodel/startodel/issues/348). The structured Solve panel, file editor, hint ladder, solution insertion, Check results and attempt history landed in [#349](https://github.com/startodel/startodel/issues/349). Learner Tools and review notes (#350), remaining progress changes and legacy migration (#352) remain pending. The [glossary](../CONTEXT.md) and [agent guide](../agent-guide/README.md) describe current behavior.

## Context

Before this decision, Topics without Quizzes allowed Exercise self-assessment as evidence for Mastery 2. Authors could select which Exercises appeared in verified practice totals. Neither rule told learners which task to revisit or when. Stopping to solve one can interrupt a Lesson.

## Decision

Exercises are optional practice. Under [ADR 0035](0035-unlock-on-completion.md) a learner can already finish a Track with zero Exercises. Exercises never gate Lesson access, reading completion, Track completion or Mastery. Drop the requirement in [ADR 0008](0008-lesson-blocks.md) to include an Exercise in every Topic.

**The learner's agent is optional.** Every learner can complete a whole Track and every Exercise in the web UI. The UI provides hints, the full reference solution, **Insert into editor**, **Check**, **Done for now**, the Practice Queue, review and progress. MCP Tools give the learner's agent access to the same server operations. Every learner feature must work without MCP.

**Only Quiz evidence can raise Mastery to 2 automatically.** Require at least one Quiz and a passing latest Quiz Attempt on every current Quiz under [ADR 0013](0013-mastery-auto-raise.md). This supersedes the Exercise-only exception in [ADR 0031](0031-exercise-attempts-and-review-enrollment.md). Replace verified practice counts, statuses and selection by `requiredForPracticeCompletion` with a separate Practice Queue and Practice Level.

### Exercise v2

Exercism is the reference model for Exercise v2. Pair short [concept exercises](https://github.com/exercism/docs/blob/main/building/tracks/concept-exercises.md) on one idea with freer [practice exercises](https://github.com/exercism/docs/tree/main/building/tracks/practice-exercises) that let learners choose an approach. Keep the parts separate so learners can read the instructions, inspect visible tests and edit the starter independently.

| Exercism part | Exercise v2                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Introduction  | `introduction` names the concept, Terms or Topic Objective reinforced on the Lesson announcement card.                                  |
| Instructions  | `statement` contains a one-sentence `goal`, `requirements`, `examples` with `input` and `output`, `constraints` and `estimatedMinutes`. |
| Hints         | `hints` progress from nudge to concept to near-solution.                                                                                |
| Starter stub  | The learner edits files with role `starter`.                                                                                            |
| Tests         | Learners read `test` files. The server also runs `hiddenTest` files. Each test maps to an entry in `checks`.                            |

Startodel makes Exercises optional and adds hidden tests, independently checked steps inside one Exercise and a Practice Queue. Require `difficulty` (`easy`, `medium` or `hard`) and a positive integer `statement.estimatedMinutes` for the whole Exercise. Target one goal in 5 to 10 minutes. Require `capstone: true` above 15 minutes.

Keep one Block per Exercise. Without `steps`, treat the Exercise itself as one step. Larger tasks use an ordered `steps` array. Each array entry has a stable `id` unique within the Block, instructions, its own Checks or rubric, hints, solution and separate Exercise Attempts. All steps serve one goal.

- Each task or step has a `kind`. Ship `write` (implement), `fix`, `predict` and `explain` first. Defer `fill` and `parsons`. A `predict` step checks submitted text against the output of a visible read-only program. Use [ADR 0054](0054-runnable-and-annotated-code-blocks.md) for unscored predictions while reading.
- `files` is an array of `{ path, role, content }`. Only `starter` files are editable. Show `test` and `readonly` files read-only. Learners can open the `solution` files and worked explanation together at any time. Keep `hiddenTest` files server-side, out of browser responses, public projections and Translations. Translate learner-facing prose only.
- Executable steps require a [Runner](0053-code-runner-service.md) runtime ID such as `runtime: "node-26"`, the harness variant `command: "test"` and at least one **Check**, an independently tested condition. Each entry in `checks` carries a unique `id`, `title`, `visibility` (`visible` or `hidden`) and an `onFail` hint pointing to the concept without revealing the solution. For `explain`, provide a `rubric` of criteria for self-assessment or optional agent review.

### In the Lesson

The announcement card shows the goal and what it reinforces. Show difficulty and estimated minutes both on the card and in the Practice Queue. **Solve** opens a side panel over the Lesson, or a full-height sheet on mobile. Closing it restores the same Block and scroll position. **Later** queues the first unfinished step. Learners can skip both actions, keep reading and solve accessible steps at any time.

**Done for now** lets the learner close an unfinished Exercise without penalty. Keep the step available in the Practice Queue without recording a failed attempt.

### Checking an answer

Learners can open any hint or the full reference solution at any time. Require no Check or prior hint and keep no access counters. **Insert into editor** copies the reference answer into the editor. The learner can edit it or press **Check** immediately. A pass solves the step as usual, with no penalty, visible mark or separate label.

One **Check** button submits the current step. For executable steps, the app sends the learner's answer and stored tests to the Runner. The Runner API returns raw output and execution status under [ADR 0053](0053-code-runner-service.md). The app server parses the harness report and maps Check IDs to the [Exercism `results.json` format](https://github.com/exercism/docs/blob/main/building/tooling/test-runners/interface.md).

- Return `version: 2` and an overall `status`. Use `error` with a safe top-level `message` if no test ran, all tests errored or the report is incomplete. Otherwise use `pass` if every Check passed and `fail` if any failed or errored. The Runner's `ok` alone cannot establish a pass.
- Return visible results in `tests` in authored order. Each has `name` (Check title), `status` (`pass`, `fail` or `error`), `message`, `output` (up to 500 characters of program output) and optional `test_code`. Show expected versus actual values on failure or an error diagnostic in `message`, alongside the output.
- Include hidden Checks in the overall result. For hidden Checks, send only the title and, on failure, `onFail` to the UI. Keep Hidden Tests, hidden Checks and individual hidden results out of learner MCP responses, search, previews and attempt history. Only the original Owner can validate a saved Block. Validation findings can identify failing hidden Checks by id alone.

Each Exercise and step is either **solved** or **not solved**. Only the server assesses executable steps. Require one result per expected Check ID for the submitted answer and Block Hash. Record `got-it` for `pass` and `not-yet` for `fail`, both with `assessmentMethod: "test_execution"` and `serverVerified: true`. An overall `error` leaves the Exercise Attempt unassessed. Historical claims remain unverified.

For `explain`, **Check** shows the rubric in the web UI. The learner compares the answer with the criteria and records `got-it` or `not-yet` with `assessmentMethod: "self"`.

A step is solved when its latest assessed Exercise Attempt on the current Block Hash is `got-it`. An Exercise is solved when all its steps are solved.

The Session API uses `/api/lessons/{id}/exercise/{blockId}`. Send `POST /check` with `stepId` for stepped Exercises and an optional `submissionId` UUID. For `write` and `fix`, send `files` mapping every starter path to its edited text. For `predict`, send `prediction` as text. The server compares it with complete stdout from the visible program. For `explain`, send `rubric: true` to read the criteria without saving an attempt, then `answer` and `assessment` to record the learner’s self-assessment. Read `GET /attempts` with an optional `x-startodel-step` filter, or `GET /attempts/{attemptId}`. The saved result has `runResults` in the format above and a separate `hiddenChecks` list of titles and applicable clues. Apply the Reading Language to current results. Preserve original wording when the Block Hash changes.

### Practice Queue and Practice Level

The **Practice Queue** schedules steps independently of ReviewItems. Keep one entry per Owner, Lesson, Block ID and optional step ID across Tracks. Start in box 0 on Later, Done for now, a solution view or the first assessment.

- Later and Done for now make a new step due now and preserve an existing schedule.
- A pass (`got-it`) advances one box up to 4. Any other assessment returns the step to box 0. Schedule from assessment using the resulting box's interval (1, 3, 7, 16 or 35 days) under [ADR 0009](0009-mastery-and-leitner-reviews.md). A first pass normally makes the step due in three days and a failure in one. Pending answers and delivery retries never move it.
- When a learner views a v2 solution, make the step due in one day or keep any earlier due date. For that Exercise Attempt, use the one-day interval of box 0 even on a pass. Update the box and solved status as usual.
- List due steps oldest first through the learner's current calendar day under [ADR 0039](0039-review-due-calendar-day.md). Keep solved steps scheduled. Exclude removed, inaccessible or changed steps. A new Block Hash starts fresh.

The **Practice Level** is the lowest box among the learner's queued steps for a Topic, including upcoming steps. It describes spacing only. Show a text label separate from the [Mastery ring](0050-elevation-and-mastery.md). Omit the level for an empty queue. Show a secondary dashboard link with the due practice count only when at least one step is due. Preserve [Review enrollment](0036-review-level-one-topics.md), [Practice Quiz Re-asks](0043-practice-reask-and-question-variants.md), Review counts and the [Next Step](0040-active-track-next-step.md). Leave filters and panel layout to the implementing issue.

The Session API accepts `POST /api/lessons/{id}/exercise/{blockId}/practice` with `action` set to `later` or `done-for-now` and `stepId` for a stepped Exercise. `GET /api/practice-queue` returns the learner’s `due` and `upcoming` steps. Progress always shows the Practice Queue, including when it is empty.

### Progress summary

Show Track progress in the web UI. Report Lessons read and total, Quiz mistakes and Practice Level by Topic. Group Exercises as solved, deferred with Later or Done for now, attempted but unsolved or not started. Use due Reviews and the existing Next Step to suggest what to review next. List due Exercise steps separately. Let learners review their Exercise Attempts and add review notes in the UI.

### The learner's agent

Extend the [Lesson Tools](../../apps/web/server/mcp/catalog.ts) and [practice Tools](../../apps/web/server/mcp/practice.ts) under [ADR 0005](0005-mcp-transport-and-token-model.md). Bind `forUser(db, userId)` to the learner authenticated by the Connection or MCP Token. Never accept `userId`, `ownerId` or an equivalent Tool argument. Check Enrollment and Lesson access. Treat missing and foreign records alike.

- `get_lesson` returns the statement, steps, learner files, visible tests and visible Checks. Exclude solutions and unrevealed hints from Lesson reads, searches, previews and write responses under [ADR 0024](0024-lesson-block-edits.md).
- Add `list_exercise_attempts` for history by Lesson, Block and optional step, and `get_exercise_attempt` by `attemptId`. Return the learner's submitted code, visible run results, program output, feedback, review note and version status.
- Extend `submit_exercise_attempt` with `stepId` for stepped Exercises and the learner's edited files or answer. For executable work, submission runs Check on the learner's behalf. The app supplies tests and runtime settings and enforces the same Session requirement, resource limits and per-User rate limit as the UI. A delivery retry returns the saved result without running again.
- By default the agent offers hints first through `get_next_exercise_hint`. When the learner asks for the v2 solution, call `reveal_exercise_solution` with `learnerRequested: true` and show the full solution immediately, even before any hint or Check. The agent may offer to walk through it.
- Keep `assess_exercise_attempt` for legacy Exercises and optional agent review of v2 `explain` answers. For v2 explanations use `assessmentMethod: "agent_review"` with `got-it` or `not-yet`. Reject agent assessments of executable v2 steps. The same Tool accepts a `reviewNote` alone for code quality feedback on any attempt. Show it in the learner's attempt history. Saving a note preserves `feedback`, evidence, assessment, run results and solved status.
- Extend `get_progress` with a `track` filter and return the same [progress summary](#progress-summary) as the web UI.

### Author validation

The MCP Tool `validate_exercise` dry-runs each executable step on the Runner. The starter must fail at least one Check, the solution must pass all Checks and its output for each example must match the statement. For `predict`, use an empty prediction as the starter. Return structured findings by field, step and visible Check ID without creating Exercise Attempts. Run only structural and rubric checks for `explain`.

For validation, pair solution files with starter paths in authored order. Use the same Runner request and report mapping as Server Check. For `predict`, compare both predictions with stdout from one run of the single visible Node program with empty stdin.

The Statement has no Step selector or function-call syntax. Check examples against one selected program. For `write` and `fix`, a single starter named `main` with a supported Node extension designates a stdin program. Substitute its single solution and include read-only files. For `predict`, use the visible program. Pass `input` unchanged as stdin and compare complete stdout with `output` as in [ADR 0054](0054-runnable-and-annotated-code-blocks.md). Report `exercise_example_mismatch` on a difference. Ambiguous examples, incomplete results and skipped runs are `not_verified`. Share the per-User Runner limit and the call and time budgets used for Expected Output checks. Keep Exercise execution separate from `check_track`.

Extend the advisory [`check_track` warnings](0025-track-content-checks.md).

- Report `exercise_missing_goal`, `exercise_missing_estimated_minutes`, `exercise_missing_difficulty` and `exercise_missing_checks` on incomplete v2 content. Require Checks only for executable work. Strict writes still require the fields.
- For an Exercise without steps, warn with `exercise_too_long` above the 10-minute target or for a Capstone. Strict writes already require a Capstone above 15 minutes. For a non-capstone without steps, warn with `exercise_multiple_goals` for multiple sentences, a semicolon joining actions or more than six requirements.
- Report `exercise_starter_passes_all_checks`, `exercise_solution_fails_checks`, `exercise_no_visible_check`, `exercise_without_examples` and `exercise_hidden_test_leaks`. Keep prompt and fenced solution checks on legacy Exercises. Retire the default `topic_without_exercise` warning. Authors can still request `checkWriteExercise`.

## Consequences

**Existing Topics without Quizzes lose the automatic path from Mastery 1 to 2.** Even if every Exercise is assessed as Got it, reading earns at most level 1. A higher Mastery level requires an external assessment with evidence through `set_mastery`, as for levels 3 and 4, or adding and passing Quizzes. Preserve earned Mastery and existing Review schedules. Add a `topic_without_quiz` warning in `check_track` for each Topic with Lessons and no Quiz.

For v2, store a private `solutionViewed` flag in the Exercise Attempt metadata. Set it for views through either the web UI or MCP. If the learner opens the solution before submitting, attach the flag to the next attempt for that step and Block Hash. Keep one pending marker per learner, Lesson, Block, Step and original Block Hash. A reveal and the next save serialize on the learner’s Topic. The save consumes the marker in the Attempt transaction. Include pending rows in the signed exclusive reset snapshot and deletion without counting them in the preview. Use the flag only to schedule earlier practice. Never expose it in the UI, MCP responses or analytics.

Preserve the [Exercise Attempt](0031-exercise-attempts-and-review-enrollment.md), its Original Language Block Hash (`exerciseHash`) and `versionStatus` (`current`, `outdated` or `unknown`). Extend the `submissionId` retry check to require the same Lesson, Block and `stepId` when present. A different step is a conflict. Legacy Exercises still render `prompt`, `solution`, `starterCode`, `hints` and `kind`. They retain self-assessment and unlock the solution on first save. Accept and ignore `requiredForPracticeCompletion` until a separate agent-assisted migration removes it.

Add the v2 shape to the strict core Block schema. Add the step ID, run results, server verification flag, solution view flag and review note to `exercise_attempts`. Give the Practice Queue table composite foreign keys for ownership under [ADR 0011](0011-composite-ownership.md) and [ADR 0044](0044-enrollment-replaces-fork.md). Include its rows in the exclusive progress reset checks of [ADR 0052](0052-track-progress-reset.md).

Drop verified practice totals from `get_progress`, `get_track_graph` and [Author Analytics](0041-author-analytics.md). Keep Exercises attempted and the Lesson breakdown. Test new relationships with two Users. Extend [`UiExerciseWorkbench` and `UiTestRunner`](../design/PLANNED.md), add showcase specimens and update both Russian and English message catalogs.

Every new Tool requires two-User HTTP isolation tests. In the same PR, update Track authoring in `docs/agent-guide` and the `check_track` warnings, then regenerate the guide and skills copies with `pnpm guide:build && pnpm skills:build`. These updates apply to every change to authoring, Block or Exercise fields, MCP Tools or learner-visible behavior.
