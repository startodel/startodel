# 55. Optional Exercise practice and Exercise v2

## Status

[ADR 0056](0056-track-exercises.md) supersedes the in-Lesson card, latest-assessment rule, solution view handling and all Exercise scheduling, including the one-day interval after viewing a solution, the Practice Queue and Practice Level. This also applies to unmigrated Blocks. The in-Lesson Solve panel remains available without Later or Done for now. **Historical ([#423](https://github.com/startodel/startodel/issues/423), [ADR 0056](0056-track-exercises.md)).** That panel is retired. Create new practice with `create_track_exercise` and read attempts with `list_exercise_attempts`. The scheduling rules and the instruction to insert a new Exercise Block for a different task are historical.

Accepted. The [Exercise v2 schema, projections and static warnings in #344](https://github.com/startodel/startodel/issues/344) have landed. The Session solution route accepts `x-startodel-step` for a Step and `x-startodel-hint` for one Hint tier instead of the solution. Only the original Owner reading original Exercise v2 Blocks as MCP JSON receives their private fields. Server Check, verified Exercise Attempts, Session history and private solution views landed in [#345](https://github.com/startodel/startodel/issues/345). Author validation with `validate_exercise` landed in [#346](https://github.com/startodel/startodel/issues/346). The Practice Queue, Practice Level and Quiz-only automatic Mastery 2 landed in [#347](https://github.com/startodel/startodel/issues/347). The Lesson announcement card, initial Solve panel, Later and Done for now landed in [#348](https://github.com/startodel/startodel/issues/348). [#349](https://github.com/startodel/startodel/issues/349) added the structured Solve panel, file editor, hint ladder, reference solution, Insert into editor, Check results and attempt history to the web UI.

The [learner Tools](#the-learners-agent) for history, Check, explanation assessment, hints and solution reveal shipped in [#350 part 1](https://github.com/startodel/startodel/issues/350). Private review notes and the Track progress summary shipped in #350 part 2 through both MCP and the web UI. The [glossary](../CONTEXT.md) and [agent guide](../agent-guide/README.md) describe current behavior.

The legacy Exercise report, read-only draft Tool and [migration procedure](../agent-guide/07-lessons-and-blocks.md#migrate-one-legacy-exercise-to-exercise-v2) shipped in [#352](https://github.com/startodel/startodel/issues/352). Track Owners still need to migrate their existing content. Removal of `requiredForPracticeCompletion` from the schema is pending a report across all stored Lessons. No such report has run yet, so the number of Blocks that still carry the field is unknown. **Historical ([#423](https://github.com/startodel/startodel/issues/423), [ADR 0056](0056-track-exercises.md)).** `draft_exercise_migration`, the guide anchor `#migrate-one-legacy-exercise-to-exercise-v2` and `requiredForPracticeCompletion` are retired. Create new practice with `create_track_exercise`.

## Context

Before this decision, Topics without Quizzes allowed Exercise self-assessment as evidence for Mastery 2. Authors could select which Exercises appeared in verified practice totals. Neither rule told learners which task to revisit or when. Stopping to solve one can interrupt a Lesson.

## Decision

Exercises are optional practice. Under [ADR 0035](0035-unlock-on-completion.md) a learner can already finish a Track with zero Exercises. Exercises never gate Lesson access, reading completion, Track completion or Mastery. This supersedes the requirement in [ADR 0008](0008-lesson-blocks.md) to include an Exercise in every Topic.

**The learner's agent is optional.** Every learner must be able to complete a whole Track and every Exercise without MCP. The web UI provides hints, the full reference solution, **Insert into editor**, **Check**, **Done for now**, Exercise Attempt history, the Practice Queue, Reviews and Progress. The [learner’s agent](#the-learners-agent) can read the Exercise and history, request help, submit work and assess explanations.

**Only Quiz evidence can raise Mastery to 2 automatically.** Require at least one Quiz and a passing latest Quiz Attempt on every current Quiz under [ADR 0013](0013-mastery-auto-raise.md). This supersedes the Exercise-only exception in [ADR 0031](0031-exercise-attempts-and-review-enrollment.md). The separate Practice Queue and Practice Level replace verified practice counts, statuses and selection by `requiredForPracticeCompletion`.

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

- Each task or step has a `kind`. The supported kinds are `write` (implement), `fix`, `predict` and `explain`. The `fill` and `parsons` kinds remain deferred. A `predict` step checks submitted text against the output of a visible read-only program. Use [ADR 0054](0054-runnable-and-annotated-code-blocks.md) for unscored predictions while reading.
- `files` is an array of `{ path, role, content }`. Only `starter` files are editable. Show `test` and `readonly` files read-only. Learners can open the `solution` files and worked explanation together at any time. Keep `hiddenTest` files server-side, out of browser responses, public projections and Translations. Translate learner-facing prose only.
- Executable steps require a [Runner](0053-code-runner-service.md) runtime ID (`node-26` or `python-3.15`), the harness variant `command: "test"` and at least one **Check**, an independently tested condition. Each entry in `checks` carries a unique `id`, `title`, `visibility` (`visible` or `hidden`) and an `onFail` hint pointing to the concept without revealing the solution. For `explain`, provide a `rubric` of criteria for self-assessment. The learner may also ask an agent to assess the explanation against that rubric.

### In the Lesson

The announcement card shows the goal and what it reinforces. Show difficulty and estimated minutes both on the card and in the Practice Queue. **Solve** opens a side panel over the Lesson, or a full-height sheet on mobile. Closing it restores the same Block and scroll position. **Later** queues the first unfinished Step, or the first Step if all are solved. Learners can skip both actions, keep reading and solve accessible steps at any time.

**Done for now** lets the learner close an unfinished Exercise without penalty. It keeps the selected Step in the Practice Queue without recording an Exercise Attempt or changing its solved status.

### Checking an answer

Learners can reveal hints one tier at a time in the Solve panel before any Check. They can open the full reference solution at any time, even before the first hint or Check. The Session route accepts any available hint tier directly. It keeps no access counters. **Insert into editor** copies the reference answer into the editor. The learner can edit it or press **Check** immediately. A pass solves the step as usual, with no penalty, visible mark or separate label.

One **Check** button submits the current step. For executable `write` and `fix` Steps, the app server sends the learner's answer and stored tests to the Runner. The Runner API returns raw output and execution status under [ADR 0053](0053-code-runner-service.md). The app server parses the harness report and maps Check IDs to the [Exercism `results.json` format](https://github.com/exercism/docs/blob/main/building/tooling/test-runners/interface.md).

- Return `version: 2` and an overall `status`. Use `error` with a safe top-level `message` if no test ran, all tests errored or the report is incomplete. Otherwise use `pass` if every Check passed and `fail` if any failed or errored. The Runner's `ok` alone cannot establish a pass.
- Return visible results in `tests` in authored order. Each has `name` (Check title), `status` (`pass`, `fail` or `error`), `message` and `output` (up to 500 characters of program output). The server omits the optional `test_code` field. Show expected versus actual values on failure or an error diagnostic in `message`, alongside the output.
- Include hidden Checks in the overall result. Session and MCP Check results and Exercise Attempt history show only the title of each hidden Check and, on failure, its `onFail` clue. Keep Hidden Test source, output, diagnostics and individual statuses out of learner responses. Keep hidden Checks out of learner Lesson reads, search and previews.

Each Exercise and step is either **solved** or **not solved**. Only the server assesses executable steps. Require one result per expected Check ID for the submitted answer and Block Hash. Record `got-it` for `pass` and `not-yet` for `fail`, both with `assessmentMethod: "test_execution"` and `serverVerified: true`. An overall `error` leaves the Exercise Attempt unassessed. Historical claims remain unverified.

For `explain`, **Check** shows the rubric in the web UI. The learner compares the answer with the criteria and records `got-it` or `not-yet` with `assessmentMethod: "self"`.

A step is solved when its latest assessed Exercise Attempt on the current Block Hash is `got-it`. An Exercise is solved when all its steps are solved.

The Session API uses `/api/lessons/{id}/exercise/{blockId}`. Send `POST /check` with `stepId` for stepped Exercises and an optional `submissionId` UUID. For `write` and `fix`, send `files` mapping every starter path to its edited text. For `predict`, send `prediction` as text. The server compares it with complete stdout from a single visible Node or Python program. For `explain`, send `rubric: true` to read the criteria without saving an attempt, then `answer` and `assessment` to record the learner’s self-assessment. Read `GET /attempts` with an optional `x-startodel-step` filter, or `GET /attempts/{attemptId}`.

The Solve panel lists the selected Step’s attempts with the submitted code or answer and any feedback. Runner-backed attempts include `runResults` and a separate `hiddenChecks` list of titles and applicable clues. Self-assessed explanations have no Run Results. Apply the Reading Language to current results. Preserve original wording when the Block Hash changes.

### Practice Queue and Practice Level

The **Practice Queue** schedules steps independently of ReviewItems. Keep one entry per Owner, Lesson, Block ID and optional step ID across Tracks. Start in box 0 on Later, Done for now, a solution view or the first assessment.

- Later and Done for now make a new step due now and preserve an existing schedule.
- A pass (`got-it`) advances one box up to 4. Any other assessment returns the step to box 0. Schedule from assessment using the resulting box's interval (1, 3, 7, 16 or 35 days) under [ADR 0009](0009-mastery-and-leitner-reviews.md). A first pass normally makes the step due in three days and a failure in one. Pending answers and delivery retries never move it.
- When a learner views a v2 solution, make the step due in one day or keep any earlier due date. For that Exercise Attempt, use the one-day interval of box 0 even on a pass. Update the box and solved status as usual.
- List due steps oldest first through the learner's current calendar day under [ADR 0039](0039-review-due-calendar-day.md). Keep solved steps scheduled. Exclude removed, inaccessible or changed steps. A new Block Hash starts fresh.

The **Practice Level** is the lowest box among the learner's queued steps for a Topic, including upcoming steps. It describes spacing only. Show a text label separate from the [Mastery ring](0050-elevation-and-mastery.md). Omit the level for an empty queue. Show a secondary dashboard link with the due practice count only when at least one step is due. Preserve [Review enrollment](0036-review-level-one-topics.md), [Practice Quiz Re-asks](0043-practice-reask-and-question-variants.md), Review counts and the [Next Step](0040-active-track-next-step.md). Leave filters and panel layout to the implementing issue.

The Session API accepts `POST /api/lessons/{id}/exercise/{blockId}/practice` with `action` set to `later` or `done-for-now` and `stepId` for a stepped Exercise. `GET /api/practice-queue` returns the learner’s `due` and `upcoming` steps. Progress always shows the Practice Queue, including when it is empty.

### Progress summary

Progress shows completed and total Topics by Track. For each Topic it lists Lessons read and total, Mastery, Practice Level when available and the next Review date. The Practice Queue lists due and upcoming Steps separately. Learners can review their Exercise Attempts in the Lesson’s Solve panel.

**Track progress** on the Track page and `GET /api/tracks/{id}/progress` show Lessons read and total for the Track and each Topic, Mastery and optional Practice Level by Topic, and Quiz mistakes. Take wrong first choices and gaps from the latest Quiz Attempt per current Quiz, including Practice. Apply the Lesson’s Question Hash check to the entire Quiz before showing mistakes. Return due Reviews and the existing Track-scoped Next Step. List due Exercise Steps separately, including solved ones. Apply the Session’s local calendar day or UTC for MCP.

Group each current Exercise once, in this order.

1. **Solved** when every Step’s latest assessed attempt on the current Block Hash is `got-it`.
2. **Deferred** when any Step is in the Practice Queue with no assessed attempt on that hash. This includes Later and Done for now. The queue stores no reason. Never infer which action scheduled a Step.
3. **Attempted but unsolved** for any other Exercise with a current attempt, including an unassessed answer or a Runner error.
4. **Not started** otherwise.

**Attempt history** in Solve and in legacy Exercises lets the learner add, edit or clear a private plain-text review note. Send `PUT /api/lessons/{id}/exercise/{blockId}/attempts/{attemptId}/review-note` with `reviewNote` of up to 5,000 characters. A blank string or `null` clears it. Notes stay outside Author Analytics.

### The learner's agent

The [Lesson Tools](../../apps/web/server/mcp/catalog.ts) and [Exercise Tools](../../apps/web/server/mcp/exercises.ts) follow [ADR 0005](0005-mcp-transport-and-token-model.md). Bind `forUser(db, userId)` to the learner authenticated by the Connection or MCP Token. Never accept `userId`, `ownerId` or an equivalent Tool argument. Check Enrollment and Lesson access. Treat missing and foreign records alike.

- For learners, `get_lesson` returns the Statement, Steps, learner files, visible tests and visible Checks. Only the original Owner reading original JSON receives the private Exercise v2 fields. Learner Lesson reads, searches, previews and write responses omit solutions and hints under [ADR 0024](0024-lesson-block-edits.md).
- Without a filter, `get_progress` includes Topic Mastery and Practice Level, Track completion counts, due Review count, recent Quiz Attempts and the five latest Exercise Attempts.

#### Shipped in #350 part 1

- `list_exercise_attempts` reads history by Lesson, Block and optional Step. `get_exercise_attempt` reads one entry by `attemptId`. Both use the Solve panel projection for the submitted files or answer, feedback, assessment, version status, visible Run Results, program output and limited hidden Check clues. **Historical ([ADR 0056](0056-track-exercises.md)).** `get_exercise_attempt` is retired. `list_exercise_attempts` reads Track Exercise history by `exerciseId` and an optional `stepId`.
- `submit_exercise_attempt` takes `stepId` for stepped Exercises. For executable work, pass `files` for every starter path or `prediction` for a prediction. Check supplies the tests and runtime settings on the server. It uses the authenticated User's Runner client, resource limits and learn per-minute budget shared with the Session API. A busy or rate-limited Runner adds `retryAfterSeconds` to the Tool error. A delivery retry returns the saved result without running again.
- For `explain` and legacy Exercises, `submit_exercise_attempt` saves the learner's `answer`. An explanation returns the current rubric. `assess_exercise_attempt` accepts `self` or `agent_review` and `got-it` or `not-yet` for explanations. Legacy Exercises also accept `partly`. Only the server assesses executable Steps.
- Offer hints first by default through `get_next_exercise_hint`. Return the first available hint or the requested `tier` in the Reading Language. Keep no hint history. When the learner asks, call `reveal_exercise_solution` with `learnerRequested: true` and show the full v2 solution immediately, even before any hint or Check.
- These two help Tools share a per-User limit of 30 requests per minute in each server process. Reuse the Runner client’s in-memory limiter with an independent budget. This limits repeated requests across credentials without writing access events or tracking Exercises, Steps or tiers.

#### Shipped in #350 part 2

- `assess_exercise_attempt` accepts `reviewNote` alone with the Lesson, Block and attempt identifiers for any attempt. It returns `attemptId` and `reviewNote`. Both history Tools include the note. Saving a note preserves feedback, evidence, assessment, Run Results, solved status and the Practice Queue.
- With `track` (slug or UUID), `get_progress` returns the same [progress summary](#progress-summary) as the web UI.

### Author validation

The MCP Tool `validate_exercise` dry-runs each executable Step for the original Owner of a saved Block or the caller supplying an inline Block. Return findings by field and Step without creating Exercise Attempts. For `predict`, use an empty prediction as the starter. Run only structural and rubric checks for `explain`.

For `write` and `fix`, the starter must fail or error on at least one Check and the solution must pass every Check. A complete report counts even if every Check errored. On `exercise_solution_fails_checks`, retain `checkIds` and `hiddenCheckIds` and return `failures` in authored order with each failing Check’s `id`, `visibility` and `message`. Node formats expected and actual values in the message. An incomplete report gives `exercise_not_verified` with available stderr and any file-level failure message. Limit each diagnostic to 1,024 characters.

For validation, pair solution files with starter paths in authored order. Use the same Runner request and report completeness checks as Server Check. For `predict`, compare both predictions with stdout from one run of the single visible Node or Python program with empty stdin.

The Statement has no Step selector or function-call syntax. Check examples against one selected program. For `write` and `fix`, a single starter named `main` with a supported Node extension or `.py` designates a stdin program. Substitute its single solution and include read-only files. For `predict`, use the visible program. Pass `input` unchanged as stdin and compare complete stdout with `output` as in [ADR 0054](0054-runnable-and-annotated-code-blocks.md). Report `exercise_example_mismatch` on a difference. Ambiguous examples, incomplete results and skipped runs are `not_verified`. Share the author per-minute budget, separate from learner Run and Check, and the call and time budgets used for Expected Output checks. When the Runner is busy or rate limited, keep the reason on each affected finding and return `retryAfterSeconds` once alongside `findings` and `runnerBudget`. Keep Exercise execution separate from `check_track`.

Only `validate_exercise` reports `exercise_starter_passes_all_checks` and `exercise_solution_fails_checks` from runs. The advisory [`check_track` warnings](0025-track-content-checks.md) cover static Exercise checks.

- Strict writes and draft validation require `statement.goal`, `statement.estimatedMinutes` and `difficulty` on the Exercise, plus a `checks` array on each task or Step. A `write` or `fix` task with tests requires at least one Check. Other tasks use `checks: []`. Missing fields fail validation before `check_track` reads the Lesson.
- For an Exercise without steps, warn with `exercise_too_long` above the 10-minute target or for a Capstone. Strict writes already require a Capstone above 15 minutes. For a non-capstone without steps, warn with `exercise_multiple_goals` for multiple sentences, a semicolon joining actions or more than six requirements.
- For each `write` Step, including a single task, both Tools warn on fewer than three visible and hidden Check IDs combined (`exercise_too_few_checks`), no Hints (`exercise_no_hints`) or exactly one Hint tier (`exercise_single_hint_tier`). Count distinct cases by Check ID because one test file can cover several cases. The [Exercise quality bar](../agent-guide/references/exercise-quality.md) leaves the choice of cases and the usefulness of Hints to the author.
- Report `exercise_no_visible_check`, `exercise_without_examples` and `exercise_hidden_test_leaks`. Legacy Exercises retain prompt and fenced solution checks. The default `topic_without_exercise` warning has been retired. Authors can still request `checkWriteExercise`.

### Legacy Exercise migration

The original Owner can call `draft_exercise_migration` with `lessonId` and `blockId` from the Track report. A foreign Lesson, including an Enrollment, and a missing or ineligible Block all return the same not-found result. The Tool returns a proposed `draft` and `notes` without running code or changing stored data. Use TODO objects for missing fields so strict validation rejects them even where any nonempty text would pass. The author completes the draft, calls `validate_exercise` inline and uses the existing Block Tools to save the reviewed edit. **Historical ([#423](https://github.com/startodel/startodel/issues/423), [ADR 0056](0056-track-exercises.md)).** `draft_exercise_migration` is retired. Create a Track Exercise with `create_track_exercise`.

Keep one task and its original kind. An omitted `kind` means `write`. Never infer `fix`.

- For `write`, move `starterCode` to an editable starter and the answer to a solution file. Authors supply visible tests and matching Checks.
- For `predict`, show the program read-only and use exact stdout as the solution. For `explain`, keep any program read-only, retain the model answer in the solution and explanation, and have the author write a rubric. Both kinds use `checks: []`.

Keep the Block id when the task stays the same. [Updating the Block](0024-lesson-block-edits.md) keeps Exercise Attempts linked, but the new Block Hash makes earlier hashed attempts `outdated` in `versionStatus`. Attempts without a hash stay `unknown`. When the task changes meaningfully, insert a new Block with a fresh id and delete the old one in the same `edit_lesson_blocks` call.

## Consequences

**Existing Topics without Quizzes lose the automatic path from Mastery 1 to 2.** Even if every Exercise is assessed as Got it, reading earns at most level 1. A higher Mastery level requires an external assessment with evidence through `set_mastery`, as for levels 3 and 4, or adding and passing Quizzes. Preserve earned Mastery and existing Review schedules. `check_track` reports `topic_without_quiz` for each Topic with Lessons and no Quiz.

For v2, the Session solution route and `reveal_exercise_solution` record the same private solution view. Opening the solution before submitting sets the private `solutionViewed` flag on the next attempt for that Step and Block Hash. Keep one pending marker per learner, Lesson, Block, Step and original Block Hash. A reveal and the next save serialize on the learner’s Topic. The save consumes the marker in the Attempt transaction. Include pending rows in the signed exclusive reset snapshot and deletion without counting them in the preview. Use the flag only to schedule earlier practice. Never expose it in the UI, MCP responses or analytics.

**Historical ([#423](https://github.com/startodel/startodel/issues/423), [ADR 0056](0056-track-exercises.md)).** Legacy in-Lesson rendering, `exercise_legacy_format` and `requiredForPracticeCompletion` in the next three paragraphs are retired. The schema no longer accepts that field. Create new practice with `create_track_exercise` and read attempts with `list_exercise_attempts`.

Preserve the [Exercise Attempt](0031-exercise-attempts-and-review-enrollment.md), its Original Language Block Hash (`exerciseHash`) and `versionStatus` (`current`, `outdated` or `unknown`). The `submissionId` retry check requires the same Lesson, Block and `stepId` when present. A different step is a conflict. Legacy Exercises still render `prompt`, `solution`, `starterCode`, `hints` and `kind`. They retain self-assessment and unlock the solution on first save. The schema still accepts `requiredForPracticeCompletion` and practice ignores it.

`check_track` reports `exercise_legacy_format` once per legacy Exercise with `lessonId`, `blockId` and `patchPath` set to `prompt`. Report it by default so authors see the remaining work during normal Track checks. Warnings never block publishing. `hasRequiredForPracticeCompletion` records presence, including an explicit false.

Keep accepting and ignoring `requiredForPracticeCompletion` until the report across all stored Lessons shows no Block carries it. Rewriting stored Blocks to strip the field would change their Block Hashes and mark Exercise Attempts outdated.

The strict core Block schema includes Exercise v2. The `exercise_attempts` table stores the Step ID, Run Results, server verification flag and solution view flag. The nullable `review_note` belongs to the attempt row. Its edits invalidate a signed reset preview and deleting the attempt removes its note. The Practice Queue uses a composite foreign key for Lesson ownership under [ADR 0011](0011-composite-ownership.md) and [ADR 0044](0044-enrollment-replaces-fork.md). Its rows participate in the exclusive progress reset checks of [ADR 0052](0052-track-progress-reset.md).

`get_progress`, `get_track_graph` and [Author Analytics](0041-author-analytics.md) no longer report verified practice totals. Author Analytics retains Exercises attempted and the Lesson breakdown. Test new relationships with two Users. The Solve panel uses [`UiExerciseWorkbench` and `UiTestRunner`](../design/PLANNED.md) with showcase specimens and both Russian and English message catalogs.

Every new Tool requires two-User HTTP isolation tests. In the same PR, update Track authoring in `docs/agent-guide` and the `check_track` warnings, then regenerate the guide and skills copies with `pnpm guide:build && pnpm skills:build`. These updates apply to every change to authoring, Block or Exercise fields, MCP Tools or learner-visible behavior.
