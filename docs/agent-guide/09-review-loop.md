---
id: review-loop
title: Review due Topics
order: 9
skillDescription: Review due Topics through a Practice Quiz or agent-led practice.
---

# Review due Topics

When planning a Review for one Track, call `get_progress` with `track` (slug or UUID). Use `nextStep`, `dueReviews` and `quizMistakes` to choose a Topic and a question. Check Lesson counts and Practice Level in `perTopic`. Offer `dueExerciseSteps` separately. The `exercises` groups distinguish solved, deferred, attempted but unsolved and not started. A deferred Exercise has a queued Step without an assessment on the current Block Hash.

> **Planned in [ADR 0056](https://github.com/startodel/startodel/blob/main/docs/adr/0056-track-exercises.md).** Startodel will stop scheduling Exercises and retire the Practice Queue and Practice Level. Track Exercises already stay out of Review. Only in-Lesson Exercises use the Practice Queue.

When the Next Step recommends a Review, open its `topicId` with `get_topic`. Use `list_due_reviews` when the learner wants to choose another due Topic. Use `get_profile` to calibrate practice. For an agent-led Review, record the Verdict with `record_review_result`. Use `set_mastery` for a change in demonstrated depth.

A complete Topic at Mastery level 1 becomes due immediately if it has Quiz questions. Practice records a Quiz Attempt for each Quiz. Mastery rises to 2 when each Quiz has at least 80% correct on its latest Attempt. The Practice Verdict uses the combined first responses. A perfect score earns strong. A partial or weak Verdict schedules a retry in 24 hours if Mastery is still 1.

1. **Choose practice.** Read the due Topic and the last reason. The Reviews page updates the due Topics and the 7-day strip together when the learner’s local day changes, including when they return to the tab. For a Topic with Quizzes, offer the in-app Practice Quiz. For the recommended Review, follow its `href` to keep the chosen Track’s Reading Language. Submission records Quiz Attempts and reschedules the ReviewItem. That branch ends with the returned result and next due time. For a free-text Review, agree on a task at the learner’s current level. For an optional Exercise, follow the [learner workflow](04-agent-workflow.md). Record the Review Verdict separately with `record_review_result`.
2. **Retrieve and transfer.** Test recall, application and explanation. Ask for the mental model from memory, then change one condition in a case from their project or domain that uses the Topic’s technology and ask what happens and why. Wait for the learner’s own prediction and reasoning. For each Quiz choice, let the learner report “I'm sure” (`sure`) or “I think so” (`unsure`). Record “I don’t know” when they report a gap, teach the missing idea and re-ask. Include only the signals they give. After two other questions, revisit each miss once with an authored Question Variant when available. With fewer questions left, put the Re-ask last. Pass first responses in `record_quiz_result.answers` and extra responses separately in `reasks`, for example `[{"questionIndex":0,"variant":0,"response":{"choice":1}}]`. Pass an empty list for a Practice Quiz with no Re-asks. Give each `record_quiz_result` submission a fresh UUID in `submissionId` and reuse it if delivery needs a retry. Both indices start at zero. Use `variant: null` for the original wording. Read the recorded outcomes in `get_progress.recentQuizAttempts`. The displayed Practice score counts the first response to every question. Gaps with only correct choices, or gaps alone, earn partial.
3. **Assess once.** Quote the part of the answer that determined the Verdict in the recorded reason. Tie the quoted reasoning to the shared strong, partial or weak criteria. Finish with one recorded ReviewItem update and its next due time.
4. **Choose the next challenge.** Use the shared Mastery criteria for evidence of greater depth. If the learner missed a condition, repair that misconception before introducing a new idea, then ask for a corrected prediction in a fresh case. Treat a confident wrong answer as a misconception. End with a specific follow-up they can try before the next Review.

## Review an in-Lesson Exercise

Read the task with `get_lesson`. Resume with `list_exercise_attempts` by Lesson, Block and optional Step or `get_exercise_attempt` by attempt ID. For Exercise v2, offer `get_next_exercise_hint` first by default, one tier at a time. When the learner asks, call `reveal_exercise_solution` with `learnerRequested: true` immediately, even before a hint or Check. Show the files and explanation.

Call `submit_exercise_attempt` with the learner’s starter `files`, exact `prediction` or free-text `answer`. Use the same `submissionId` only to retry delivery. The server assesses executable Steps. Use `assess_exercise_attempt` with `assessment` only for an explanation against its rubric or a legacy answer. Record the Review Verdict separately.

For code quality feedback on any attempt, read its `reviewNote` first. Call `assess_exercise_attempt` with `lessonId`, `blockId`, `attemptId` and `reviewNote` alone. Send up to 5,000 characters of plain text to replace the note or `null` to clear it. The learner can edit it in **Attempt history**. This leaves assessment, solved status and scheduling unchanged.
