---
id: agent-workflow
title: Choose the next Topic
order: 4
---

# Choose the next Topic

Use `get_profile`, `get_progress`, `list_tracks` and `get_track_graph` to find a Topic that advances the learner’s goal. Inspect `get_topic` and `list_lessons` before deciding what to teach. `list_lessons` returns a summary of each Lesson. Read the full Lesson with `get_lesson`. For a legacy Exercise, save the learner’s answer with `submit_exercise_attempt` and give feedback before calling `assess_exercise_attempt`.

1. **Check readiness.** Choose an unread Lesson in a Topic whose prerequisites are all satisfied, including those outside the Track. A Topic with at least one Lesson is complete when every Lesson is marked read. A completed Topic or one at Mastery 2 or higher satisfies a prerequisite. Exercises are optional. A learner can finish a Track without solving any Exercises. `get_track_graph.nextAction` gives the next unread Lesson (`lesson`), a completed Track (`finished`), or a Track waiting for content (`awaiting_author`). `nextTopicId` identifies the Topic chosen for the action, when there is one. `nextLesson` mirrors the Lesson action and is null for the other two. When the study Next Step includes a `lessonId`, open that unread Lesson with `get_lesson`. When none qualifies, identify the blocking prerequisite, a cycle or a completed Track before proposing a next move.
2. **Match the learner.** Use their current project or domain to choose an example in the Track’s technology. Adjust depth, pace and prerequisite review to the learner’s experience with this Topic. Keep any foundations they asked to learn. Read an existing Lesson with `get_lesson`, or use the Lesson workflow to write one. Continue when the learner has a specific question they will be able to answer.
3. **Try a variation.** Change one input or constraint and ask the learner to predict the effect. If the prediction is wrong, repair that misconception before introducing a new idea. Treat a confident wrong answer as a misconception. Assess their explanation against the evidence rules, then call `get_guide` once the result is recorded.

## Work through an Exercise

The Lesson shows Exercise v2 on an announcement card. **Solve** opens the Statement, Steps, files and attempt history. The learner can reveal hints and the solution at any time. **Check** sends the edited starters to the server and shows program output and Check Results. **Later** queues the first unfinished Step. **Done for now** queues the selected Step and closes the panel without recording an Exercise Attempt. The learner can also keep reading. Hidden Tests stay private. Use the following save and assessment flow only for legacy Exercises.

1. Show the Exercise prompt and any starter code from `get_lesson`. Offer a hint if needed and wait for the learner’s own answer.
2. Call `submit_exercise_attempt` with `lessonId`, the Exercise’s `blockId` and the learner’s `answer`. Include `track` (slug or UUID) when studying from a Track. Generate a UUID as `submissionId` for each new answer. Reuse it only to retry delivery. The same Lesson and Block return the stored attempt, even if the answer in the retry differs. A different Lesson or Block gives a conflict. Omitting the UUID creates a new attempt on every call. Keep the returned `id`.
3. Compare the answer with the prompt and the authored solution. Accept other solutions that meet the same requirements. Point out what worked and explain any missing step. Reveal the solution only on request.
4. Put the explanation for the learner in `feedback`. Record concrete observations in `evidence`, such as the missing condition or the failing test and its output. Each field accepts up to 5,000 characters. The Lesson shows feedback. Author Analytics also shows evidence, so leave out private notes and credentials.
5. Call `assess_exercise_attempt` with the same `lessonId` and `blockId`, the saved `id` as `attemptId` and an `assessment` of `got-it`, `partly` or `not-yet`. Include the feedback and evidence. Report `assessmentMethod` as `self` for the learner’s own assessment or `agent_review` for your review. Only the server can set `test_execution` and `serverVerified`. Tools reject these claims even if you ran tests locally. Historical claims with `serverVerified: false` remain unverified. The result includes the updated `attempt` with `assessedAt` and unchanged Topic `mastery`. Reassessing updates the time and clears any omitted feedback, method or evidence.

Use `get_progress.recentExerciseAttempts` to resume from the five latest answers, assessments, feedback, reported methods, evidence and assessment times. Check `versionStatus` against the original Exercise. A matching `exerciseHash` means `current`, a changed or removed Block means `outdated` and a missing historical hash or lost Lesson access means `unknown`. If the Exercise changes between submission and assessment, assess the answer against the original prompt. The attempt keeps its hash and the result reports `outdated`.

## Mastery and Practice Level

Reading all the Lessons in a Topic can earn Mastery 1. Automatic Mastery 2 requires at least one Quiz and a passing latest Quiz Attempt on every current Quiz in the Topic. With no Quizzes, use `set_mastery` only after a separate assessment with evidence. Solving or skipping Exercises leaves Mastery, Lesson access, Track completion and Reviews unchanged.

Read `get_progress.perTopic` for each readable Topic’s `topicId`, `slug` and Mastery `level`. The optional `practiceLevel` is the lowest box among that Topic’s current Practice Queue steps, including upcoming ones. Box 0 is a real level. An empty queue has no level. `get_track_graph` reports it per Topic, as do `get_topic` and `list_topics`. Use the member ID with `get_topic` for an Enrollment.

Progress always shows the Practice Queue with due and upcoming Exercise steps. The dashboard links to it only when at least one step is due. Later and Done for now keep a step available without recording an assessment. A new step is due immediately. The first assessment also schedules a step. Each `got-it` advances one box up to 4. Other assessments return it to 0. The usual intervals are 1, 3, 7, 16 and 35 days. Viewing a v2 solution brings practice forward to at most one day away and leaves the box and solved status unchanged. The next attempt uses a one-day interval even on a pass. Pending answers and delivery retries leave the schedule alone. Only assessments on the current Block Hash affect the queue.

Offer practice when the learner wants it. Keep the Next Step from `get_guide` and handle due Reviews through the [Review workflow](09-review-loop.md).
