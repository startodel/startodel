---
id: agent-workflow
title: Choose the next Topic
order: 4
---

# Choose the next Topic

Use `get_profile`, `get_progress`, `list_tracks` and `get_track_graph` to find a Topic that advances the learner’s goal. Inspect `get_topic` and `list_lessons` before deciding what to teach. `list_lessons` returns a summary of each Lesson. Read the full Lesson with `get_lesson`. For optional practice, open an unlocked Track Exercise with `read_track_exercise`. Resume with `list_exercise_attempts`. For one in-Lesson attempt, use `get_exercise_attempt`. Offer `get_next_exercise_hint` first by default. Before calling `reveal_exercise_solution`, confirm that the learner wants to close an open Track Exercise as solved with help. Check the learner’s work with `submit_exercise_attempt`. Use `assess_exercise_attempt` to assess explanations and legacy Exercises or to leave a private review note on a saved in-Lesson attempt.

1. **Check readiness.** Choose an unread Lesson in a Topic whose prerequisites are all satisfied, including those outside the Track. A Topic with at least one Lesson is complete when every Lesson is marked read. A completed Topic or one at Mastery 2 or higher satisfies a prerequisite. Exercises are optional. A learner can finish a Track without solving any Exercises. `get_track_graph.nextAction` gives the next unread Lesson (`lesson`), a completed Track (`finished`), or a Track waiting for content (`awaiting_author`). `nextTopicId` identifies the Topic chosen for the action, when there is one. `nextLesson` mirrors the Lesson action and is null for the other two. When the study Next Step includes a `lessonId`, open that unread Lesson with `get_lesson`. When none qualifies, identify the blocking prerequisite, a cycle or a completed Track before proposing a next move.
2. **Match the learner.** Use their current project or domain to choose an example in the Track’s technology. Adjust depth, pace and prerequisite review to the learner’s experience with this Topic. Keep any foundations they asked to learn. Read an existing Lesson with `get_lesson`, or use the Lesson workflow to write one. Continue when the learner has a specific question they will be able to answer.
3. **Try a variation.** Change one input or constraint and ask the learner to predict the effect. If the prediction is wrong, repair that misconception before introducing a new idea. Treat a confident wrong answer as a misconception. Assess their explanation against the evidence rules, then call `get_guide` once the result is recorded.

## Work through an Exercise

### Track Exercises

Read `get_track_graph.exercises` in Track order. Each entry gives its `id`, title, `locked`, `remaining` Lessons and `outcome` (`not-started`, `solved` or `solved-with-help`). Wait until the learner has read every required Lesson. Call `read_track_exercise` with that `exerciseId` for the learner view, including Step ids, available Hint tiers and related Lessons. The content uses the Track’s original language. Reserve `get_track_exercise` for private authoring.

Use `exerciseId` in place of the Lesson and Block ids for `list_exercise_attempts`, `get_next_exercise_hint`, `reveal_exercise_solution`, `submit_exercise_attempt` and `assess_exercise_attempt`. Include `stepId` for help or submissions on a stepped Exercise. Assess an explanation by its saved `attemptId`. Use the same submission UUID on delivery retries.

Hints are free. Before revealing any solution, confirm the learner understands that it closes the entire Exercise as **Solved with help**. The first passing server Check or first `got-it` for an explanation counts for each Step on the current Block Hash. Passing all Steps closes the Exercise as **Solved**. Both outcomes are final, including after edits. Reopen read-only for comparison. No further submissions or reassessments are accepted. A delivery retry returns its saved result.

### Existing in-Lesson Exercises

Use `get_lesson` with `lessonId` to read the Statement, Steps, starter files, read-only files, visible tests and visible Checks. When teaching from an original Lesson the learner owns, keep the author-only fields private. The learner can use **Solve** in the Lesson, skip the Exercise, choose **Later** or close an unfinished Step with **Done for now**.

Use the Exercise’s `blockId` with the same `lessonId`. For a stepped Exercise, include the selected `stepId` for help and submissions. Omit it for a single task. Pass `track` (slug or UUID) when studying from a Track. The Tools use the Track’s Reading Language with the learner’s preferred UI language as a fallback when available.

### Help at the learner’s pace

- Offer one hint first by default. Call `get_next_exercise_hint` without `tier` for the first available hint. Read `hint.text`, let the learner try, then use `hint.tier` to choose the next tier in order from `nudge` through `concept` to `near-solution`. Pass a specific tier when requested. An unavailable tier returns “Not found”. Keep your place in the conversation. The server saves no hint history.
- After the learner requests the solution and confirms any Track Exercise closure, call `reveal_exercise_solution` with `learnerRequested: true` immediately, even before any hint or Check. Show all `solution.files` and the worked `solution.explanation`. Offer to walk through it. In **Solve**, **Insert into editor** copies the reference files to the starter paths in authored order. Let the learner choose what to submit.

### Check the learner’s work

Call `submit_exercise_attempt` with exactly one input from the table. Generate a fresh UUID as `submissionId` per answer. If delivery fails, retry with the same UUID, Exercise and Step. A saved attempt comes back with its latest assessment without running again. A different target gives a conflict. Omitting the UUID creates a new attempt on every successful call.

| Exercise                    | Input                                                                                       | What to do with the result                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Executable `write` or `fix` | `files` maps every starter path to the learner’s edited text, including unchanged starters. | Read `runResults.status` and discuss each visible test’s message and program output.                 |
| `predict`                   | `prediction` is the learner’s exact output, including newlines.                             | Compare it with the visible program’s stdout in the Check result.                                    |
| `explain`                   | `answer` is the learner’s explanation.                                                      | Show the returned `rubric` and assess the saved answer against its criteria.                         |
| Legacy                      | `answer` is the learner’s own response to the prompt.                                       | Compare it with the requirements, accept valid alternatives and reveal the solution only on request. |

For executable work, the server supplies the tests and runtime and shares the learner’s Runner limits with **Check** in the app. A pass records `got-it`, a fail records `not-yet` and an error leaves the attempt unassessed. A hidden Check contributes only its title and a clue on failure. If `submit_exercise_attempt` returns an error with `retryAfterSeconds`, explain the delay, wait that many seconds and retry the same submission. If the Runner is unavailable, retry later. Keep code review separate from solved status. Never change a run’s assessment or claim `test_execution` or `serverVerified` yourself.

For an explanation or legacy answer, give feedback and call `assess_exercise_attempt` with the same `exerciseId` or pair of `lessonId` and `blockId`, the saved `id` as `attemptId` and an `assessment` of `got-it` or `not-yet`. Legacy Exercises also accept `partly`. Use `assessmentMethod: "self"` for the learner’s own assessment or `"agent_review"` for yours. Put a concrete observation in `evidence` and the explanation for the learner in `feedback`, each up to 5,000 characters. Author Analytics includes evidence, so leave out private notes and credentials. For an in-Lesson Exercise, the result includes the updated `attempt` with `assessedAt` and unchanged Topic `mastery`. Reassessing clears omitted feedback, method and evidence.

### Leave a review note on an in-Lesson Exercise

Use `assess_exercise_attempt` with `lessonId`, `blockId`, `attemptId` and **only** `reviewNote` for feedback on any attempt, including a passing run or an unassessed answer. For example, “The function handles empty input. Rename n to itemCount so the caller can see what it counts.” Send up to 5,000 characters of plain text. Read the existing note first so you can preserve the learner’s observations. A new note replaces it. Send `null` to clear it. The result contains `attemptId` and `reviewNote`.

The learner can read and edit the same note in **Attempt history**. It stays out of Author Analytics. Keep assessment, method, evidence and feedback in a separate call. A note leaves the Check, solved status, Practice Queue and Mastery unchanged.

### Resume from history

Call `list_exercise_attempts` with `exerciseId` or the pair `lessonId` and `blockId` for the learner’s history, newest first. Add `stepId` to filter it. For in-Lesson attempts, use `get_exercise_attempt` with `attemptId` to revisit one entry. Both show the same submitted files or answer, assessment, feedback, private `reviewNote` and available Run Results as **Solve**. Check `versionStatus` before discussing old work. Outdated results retain their original wording. Historical claims with `serverVerified: false` remain unverified.

Use `get_progress.recentExerciseAttempts` to resume from the five latest answers, assessments, feedback, reported methods, evidence and assessment times. Check `versionStatus` against the original Exercise. A matching `exerciseHash` means `current`, a changed or removed Block means `outdated` and a missing historical hash or lost Lesson access means `unknown`. If the Exercise changes between submission and assessment, assess the answer against the original prompt. The attempt keeps its hash and the result reports `outdated`.

## Plan a session for one Track

Call `get_progress` with `track` (slug or UUID) when the learner asks how far they have come or what to revisit. The Track page shows the same summary under **Track progress**. Omit `track` for the workspace overview and recent attempts.

- Compare `readCount` with `lessonCount` in the single `perTrack` row and each `perTopic` row. Check `level` for Mastery and `practiceLevel` for spacing.
- Use `nextStep` for the suggested action. For a Review, follow its `href`. Choose another Topic from `dueReviews` if requested. Use `quizMistakes` to revisit wrong first choices and “I don’t know” answers on the latest Quiz Attempt when all current Question Hashes match.
- Offer `dueExerciseSteps` separately. Due lists include today and overdue items, oldest first. MCP uses UTC and the web uses the learner’s local day.
- Report `trackExercises.solved` out of `trackExercises.total` and `trackExercises.solvedWithHelp` separately. Track Exercises never enter the Practice Queue.
- For in-Lesson practice read `exercises.solved`, `deferred`, `attempted` and `notStarted` in that order. Solved requires every Step’s latest assessment to be `got-it`. Deferred means at least one queued Step has no assessment on the current Block Hash. Later and Done for now can put it there. The queue does not say why. Remaining Exercises with a current attempt are attempted but unsolved, including pending answers. The rest are not started. Use `lessonId` and `blockId` to open the task and history.

## Mastery and Practice Level

Reading all the Lessons in a Topic can earn Mastery 1. Automatic Mastery 2 requires at least one Quiz and a passing latest Quiz Attempt on every current Quiz in the Topic. With no Quizzes, use `set_mastery` only after a separate assessment with evidence. Solving or skipping Exercises leaves Mastery, Lesson access, Track completion and Reviews unchanged.

Read `get_progress.perTopic` for each readable Topic’s `topicId`, `slug` and Mastery `level`. The optional `practiceLevel` is the lowest box among that Topic’s current Practice Queue steps, including upcoming ones. Box 0 is a real level. An empty queue has no level. `get_track_graph` reports it per Topic, as do `get_topic` and `list_topics`. Use the member ID with `get_topic` for an Enrollment.

Progress always shows the Practice Queue with due and upcoming Exercise steps. The dashboard links to it only when at least one step is due. Later and Done for now keep a step available without recording an assessment. A new step is due immediately. The first assessment also schedules a step. Each `got-it` advances one box up to 4. Other assessments return it to 0. The usual intervals are 1, 3, 7, 16 and 35 days. Viewing a v2 solution brings practice forward to at most one day away and leaves the box and solved status unchanged. The next attempt uses a one-day interval even on a pass. Pending answers and delivery retries leave the schedule alone. Only assessments on the current Block Hash affect the queue.

Offer practice when the learner wants it. Keep the Next Step from `get_guide` and handle due Reviews through the [Review workflow](09-review-loop.md).
