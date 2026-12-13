# 31. Exercise Attempts and review enrollment

## Status

Accepted. [ADR 0036](0036-review-level-one-topics.md) extends enrollment to complete level-1 Topics with Quiz questions.

## Context

A learner can start a Public Track and study its Lessons in a Session. Exercise answers and the first ReviewItem previously required separate action outside this workflow.

## Decision

Store each saved Exercise answer under its Owner, Lesson and stable Block ID, with the Track it was opened from when available. Lessons shared across Tracks share the same attempt history. The first save unlocks the authored solution. An assessment applies to one saved attempt. Through MCP, the learner’s agent saves the answer with `submit_exercise_attempt` and records the assessment with `assess_exercise_attempt` using the returned attempt ID.

An optional `submissionId` UUID identifies one delivery across retries. Serialize deliveries for the same Owner and UUID with the Quiz Attempt transaction lock and enforce uniqueness with a partial index. A retry for the same Lesson and Block returns the stored Exercise Attempt, including any later assessment. It never replaces the answer or Track. Reusing the UUID for a different Lesson or Block is a conflict. Omitting it creates a new attempt on every submission.

At submission, store the Block Hash of the Exercise in the Original Language as `exerciseHash`. Compare it on each read with the current Block under the same ID. The `versionStatus` is `current` for a match, `outdated` after a change or removal and `unknown` for a legacy attempt without a hash. When the Owner loses access to the Lesson, progress keeps the answer with an unknown version and submission retries require renewed access. An edit between submission and assessment leaves the original hash intact. The assessor can still assess that answer and receives `outdated` in the response. Version status is informational and does not change Mastery.

Each assessment sets `assessedAt` and replaces the previous assessment, clearing omitted `feedback`, `assessmentMethod` and `evidence` to null. The Lesson shows feedback and flags outdated answers. The learner’s agent and [Author Analytics](0041-author-analytics.md) also receive the evidence and reported method. The Session self-assessment records `self`. An agent can report `self`, `agent_review` or `test_execution`. Startodel does not verify test execution. Historical assessment times and methods remain unknown.

Keep the Quiz rule of ADR 0013 wherever a Topic has Quizzes. For a Topic with Exercises and no Quizzes, the latest saved attempt for every current Exercise must be assessed as Got it to raise Mastery to 2. Partly, Not yet and unassessed attempts contribute no passing evidence. Earned levels are preserved. Levels 3 and 4 require external assessment.

Enroll a Topic at Mastery 2 or higher in Box 0 in the Mastery write transaction. The first review is due 24 hours after enrollment. A unique Owner and Topic pair preserves any existing schedule.

## Consequences

Review enrollment applies across Session and MCP writes. Backfilling older Mastery enrolls Topics from the time of the migration. Practice Quiz is available when the Topic contains Quiz questions. Exercise self-assessment records no Review result.
