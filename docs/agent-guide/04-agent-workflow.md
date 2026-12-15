---
id: agent-workflow
title: Choose the next Topic
order: 4
---

# Choose the next Topic

Use `get_profile`, `get_progress`, `list_tracks` and `get_track_graph` to find a Topic that advances the learner’s goal. Inspect `get_topic` and `list_lessons` before deciding what to teach. `list_lessons` returns a summary of each Lesson. Read the full Lesson with `get_lesson`. For a legacy Exercise, save the learner’s answer with `submit_exercise_attempt` and give feedback before calling `assess_exercise_attempt`.

1. **Check readiness.** Choose an unread Lesson in a Topic whose prerequisites are all satisfied, including those outside the Track. A Topic with at least one Lesson is complete when every Lesson is marked read. A completed Topic or one at Mastery 2 or higher satisfies a prerequisite. Quiz scores and Exercise assessments measure Mastery. The learner can continue reading with any score. `get_track_graph.nextAction` gives the next unread Lesson (`lesson`), a completed Track (`finished`), or a Track waiting for content (`awaiting_author`). `nextTopicId` identifies the Topic chosen for the action, when there is one. `nextLesson` mirrors the Lesson action and is null for the other two. When the study Next Step includes a `lessonId`, open that unread Lesson with `get_lesson`. When none qualifies, identify the blocking prerequisite, a cycle or a completed Track before proposing a next move.
2. **Match the learner.** Use their current project or domain to choose an example in the Track’s technology. Adjust depth, pace and prerequisite review to the learner’s experience with this Topic. Keep any foundations they asked to learn. Read an existing Lesson with `get_lesson`, or use the Lesson workflow to write one. Continue when the learner has a specific question they will be able to answer.
3. **Try a variation.** Change one input or constraint and ask the learner to predict the effect. If the prediction is wrong, repair that misconception before introducing a new idea. Treat a confident wrong answer as a misconception. Assess their explanation against the evidence rules, then call `get_guide` once the result is recorded.

## Work through an Exercise

Exercise v2 has a Statement. The Lesson currently shows it read-only. Let the learner skip it or discuss the visible task. Hidden Tests stay private. Use the following save and assessment flow only for legacy Exercises.

1. Show the Exercise prompt and any starter code from `get_lesson`. Offer a hint if needed and wait for the learner’s own answer.
2. Call `submit_exercise_attempt` with `lessonId`, the Exercise’s `blockId` and the learner’s `answer`. Include `track` (slug or UUID) when studying from a Track. Generate a UUID as `submissionId` for each new answer. Reuse it only to retry delivery. The same Lesson and Block return the stored attempt, even if the answer in the retry differs. A different Lesson or Block gives a conflict. Omitting the UUID creates a new attempt on every call. Keep the returned `id`.
3. Compare the answer with the prompt and the authored solution. Accept other solutions that meet the same requirements. Point out what worked and explain any missing step. Reveal the solution only on request.
4. Put the explanation for the learner in `feedback`. Record concrete observations in `evidence`, such as the missing condition or the failing test and its output. Each field accepts up to 5,000 characters. The Lesson shows feedback. Author Analytics also shows evidence, so leave out private notes and credentials.
5. Call `assess_exercise_attempt` with the same `lessonId` and `blockId`, the saved `id` as `attemptId` and an `assessment` of `got-it`, `partly` or `not-yet`. Include the feedback and evidence. Report `assessmentMethod` as `self` for the learner’s own assessment or `agent_review` for your review. Only the server can set `test_execution` and `serverVerified`. Tools reject these claims even if you ran tests locally. Historical claims with `serverVerified: false` remain unverified. The result includes the updated `attempt` with `assessedAt` and Topic `mastery`. Reassessing updates the time and clears any omitted feedback, method or evidence.

Use `get_progress.recentExerciseAttempts` to resume from the five latest answers, assessments, feedback, reported methods, evidence and assessment times. Check `versionStatus` against the original Exercise. A matching `exerciseHash` means `current`, a changed or removed Block means `outdated` and a missing historical hash or lost Lesson access means `unknown`. If the Exercise changes between submission and assessment, assess the answer against the original prompt. The attempt keeps its hash and the result reports `outdated`.

In a Topic with legacy Exercises and no Quizzes, Mastery rises to 2 when the latest legacy Exercise Attempt for each is `got-it`. Exercise v2 Checks never supply Mastery evidence. Version status is informational. Edits and later assessments preserve earned Mastery.

## Compare Mastery with verified practice

Read `get_progress.perTopic` for each readable Topic’s `topicId`, `slug`, Mastery `level` and `practice`. Each entry in `perTrack` sums practice across member Topics. `get_track_graph` returns `practice` for the Track and each Topic. Use the member ID with `get_topic` to inspect an Enrollment. `list_topics` covers the Owner’s Topic Catalog.

In `practice`, `total` counts the Topic’s legacy Exercises marked `requiredForPracticeCompletion: true`, or all its current legacy Exercises if none are marked. Exercise v2 Steps stay outside this total. `completed` counts those whose latest Exercise Attempt is assessed as `got-it`, including self-assessments. An outdated or unknown version counts while that Exercise ID remains in the Lesson. A new unassessed answer or lower assessment removes the pass. The status is `none` for no Exercises, `not-started` for zero passes, `partial` for some and `verified` for all.

A learner can reach Mastery 2 by passing the Quizzes alone. When the level is at least 2 and practice is `not-started` or `partial`, offer a counted Exercise. Check the prompt and the evidence before claiming the learner can solve the current task.
