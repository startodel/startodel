# 31. Exercise Attempts and review enrollment

## Status

Accepted. [ADR 0036](0036-review-level-one-topics.md) extends enrollment to complete level-1 Topics with Quiz questions. [ADR 0053](0053-code-runner-service.md) reserves test execution for the server and [ADR 0055](0055-optional-exercise-practice.md) supersedes Exercise-based Mastery, verified practice progress and first-save solution access for v2.

## Context

A learner can start a Public Track and study its Lessons in a Session. Exercise answers and the first ReviewItem previously required separate action outside this workflow.

## Decision

Store each saved Exercise answer under its Owner, Lesson and stable Block ID, with the Track it was opened from when available. Lessons shared across Tracks share the same attempt history. The first save unlocks the authored solution. An assessment applies to one saved attempt. Through MCP, the learner’s agent saves the answer with `submit_exercise_attempt` and records the assessment with `assess_exercise_attempt` using the returned attempt ID.

Under [ADR 0055](0055-optional-exercise-practice.md), only legacy Exercises unlock the solution on first save. For v2, hints and the full reference solution are available at any time, even before a save or Check.

An optional `submissionId` UUID identifies one delivery across retries. Serialize deliveries for the same Owner and UUID with the Quiz Attempt transaction lock and enforce uniqueness with a partial index. A retry for the same Lesson and Block returns the stored Exercise Attempt, including any later assessment. It never replaces the answer or Track. Reusing the UUID for a different Lesson or Block is a conflict. Omitting it creates a new attempt on every submission.

[ADR 0055](0055-optional-exercise-practice.md) also requires the same `stepId` on retries within a stepped Exercise. A different step is a conflict. For a Check, hold the equivalent session advisory lock across the saved-result lookup, execution and save. Use one pool connection and start the write transaction only after execution. Recheck Lesson access at save and retain the original Block Hash even after a concurrent edit.

At submission, store the Block Hash of the Exercise in the Original Language as `exerciseHash`. Compare it on each read with the current Block under the same ID. The `versionStatus` is `current` for a match, `outdated` after a change or removal and `unknown` for a legacy attempt without a hash. When the Owner loses access to the Lesson, progress keeps the answer with an unknown version and submission retries require renewed access. An edit between submission and assessment leaves the original hash intact. The assessor can still assess that answer and receives `outdated` in the response. Version status is informational and does not change Mastery.

Each assessment sets `assessedAt` and replaces the previous assessment, clearing omitted `feedback`, `assessmentMethod` and `evidence` to null. The Lesson shows feedback and flags outdated answers. The learner’s agent and [Author Analytics](0041-author-analytics.md) also receive the evidence and reported method. The Session self-assessment records `self`. Agents can report `self` or `agent_review`. Earlier `test_execution` claims stay readable with `serverVerified: false`. Historical assessment times and methods can be unknown.

[ADR 0053](0053-code-runner-service.md) supersedes agent-reported `test_execution`. Only the server can set it from a Runner result. [ADR 0055](0055-optional-exercise-practice.md) reserves assessment of executable v2 steps for the server. Saving a review note leaves the assessment and feedback intact.

Keep the Quiz rule of ADR 0013 wherever a Topic has Quizzes. For a Topic with Exercises and no Quizzes, the latest saved attempt for every current Exercise must be assessed as Got it to raise Mastery to 2. Partly, Not yet and unassessed attempts contribute no passing evidence. Earned levels are preserved. Levels 3 and 4 require external assessment.

[ADR 0055](0055-optional-exercise-practice.md) supersedes the exception for Topics without Quizzes. Automatic Mastery 2 requires Quiz evidence. Exercise assessments schedule practice separately. Earned levels and Review schedules stay.

### Verified practice progress

[ADR 0055](0055-optional-exercise-practice.md) supersedes this entire section. The Practice Queue and Practice Level replace the counts and statuses below. Ignore `requiredForPracticeCompletion` until migration removes it.

Passing every Quiz can earn Mastery 2 before the learner writes any code. Report verified practice separately. Within each Topic, count only current Exercises marked `requiredForPracticeCompletion: true` if any exist across its Lessons. Otherwise count all current Exercises, including those marked false. This lets authors select specific tasks while existing Topics work without edits.

For each counted Lesson and Block ID, take the learner’s latest submission by creation time, breaking ties by greatest Attempt ID. Count it as completed only for `got-it`, including self-assessment. Verification means a recorded assessment. Startodel makes no independent check. A pending retry, `partly` or `not-yet` takes the place of an earlier pass. Reassessing an older submission never makes it the latest.

An `outdated` or `unknown` version still counts while the same Exercise ID exists in that Lesson. This keeps edits to wording or the selection flag from invalidating an assessment. Give a replacement task a new ID to start fresh. Removed Exercises leave both counts.

Sum completed and total across member Topics for a Track. Report `none` for zero total, `not-started` for zero completed with a positive total, `partial` for some and `verified` for all. These counts never change Mastery, Lesson access, reading completion or Review enrollment. In particular, the Exercise-only Mastery rule still uses every current Exercise.

### Review enrollment

Enroll a Topic at Mastery 2 or higher in Box 0 in the Mastery write transaction. The first review is due 24 hours after enrollment. A unique Owner and Topic pair preserves any existing schedule.

## Consequences

Review enrollment applies across Session and MCP writes. Backfilling older Mastery enrolls Topics from the time of the migration. Practice Quiz is available when the Topic contains Quiz questions. Exercise self-assessment records no Review result.
