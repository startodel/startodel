# 31. Exercise Attempts and review enrollment

## Status

Accepted. [ADR 0036](0036-review-level-one-topics.md) extends enrollment to complete level-1 Topics with Quiz questions.

## Context

A learner can start a Public Track and study its Lessons in a Session. Exercise answers and the first ReviewItem previously required separate action outside this workflow.

## Decision

Store each saved Exercise answer under its Owner, Lesson and stable Block ID, with the Track it was opened from when available. Lessons shared across Tracks share the same attempt history. The first save unlocks the authored solution. An assessment applies to one saved attempt. Through MCP, the learner’s agent saves the answer with `submit_exercise_attempt` and records the assessment with `assess_exercise_attempt` using the returned attempt ID.

Keep the Quiz rule of ADR 0013 wherever a Topic has Quizzes. For a Topic with Exercises and no Quizzes, the latest saved attempt for every current Exercise must be assessed as Got it to raise Mastery to 2. Partly, Not yet and unassessed attempts contribute no passing evidence. Earned levels are preserved. Levels 3 and 4 require external assessment.

Enroll a Topic at Mastery 2 or higher in Box 0 in the Mastery write transaction. The first review is due 24 hours after enrollment. A unique Owner and Topic pair preserves any existing schedule.

## Consequences

Review enrollment applies across Session and MCP writes. Backfilling older Mastery enrolls Topics from the time of the migration. Practice Quiz is available when the Topic contains Quiz questions. Exercise self-assessment records no Review result.
