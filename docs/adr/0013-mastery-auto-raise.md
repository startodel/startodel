# 13. Mastery auto-raise

## Status

Accepted. Extends [ADR 0009](0009-mastery-and-leitner-reviews.md) with automatic Mastery raises. [ADR 0035](0035-unlock-on-completion.md) revises the completion and prerequisite rules. [ADR 0055](0055-optional-exercise-practice.md) supersedes the Exercise exception added by [ADR 0031](0031-exercise-attempts-and-review-enrollment.md) and requires Quiz evidence for every automatic raise to Mastery 2.

## Context

Lesson Progress and scored Quiz Attempts provide evidence for the first two Mastery levels. A learner can produce that evidence in a Session or through an MCP Tool, across multiple Tracks sharing a Topic.

## Decision

In the same transaction as marking a Lesson read or recording a Quiz Attempt, serialize evidence updates for the Owner's Topic. Raise Mastery to 1 once all its Lessons are read, and to 2 once every Quiz in its current Lessons has a passing latest Quiz Attempt. A Quiz Attempt passes with at least 80% of all questions correct. For a nonempty Quiz, `quizAttemptPassed` in `@startodel/core` requires at least `ceil(4 × total / 5)` correct first responses. Each rule requires at least one corresponding Lesson or Quiz. Identify a Quiz by Lesson and stable Block ID. Either action evaluates both rules and returns the resulting level.

## Consequences

Successful Quiz Attempts can raise Mastery before all Lessons are read. A later failing Quiz Attempt blocks a new raise based on that Quiz until a passing Quiz Attempt replaces it. Automatic updates never lower Mastery. An automatic raise clears the previous level’s evidence. If the level stays the same, its evidence is preserved. Only the external agent assesses levels 3 and 4 through `set_mastery`. Originally, a Mastery raise counted toward completion in every Track containing the Topic. Under ADR 0035, a Topic is complete when it has at least one Lesson and all its Lessons are read. A nonempty Track finishes when every member Topic is complete. Mastery 2 or higher still satisfies a prerequisite.

[ADR 0031](0031-exercise-attempts-and-review-enrollment.md) extends this decision with saved Exercise Attempts, self-assessment and automatic review enrollment. Exercise assessments leave Mastery unchanged under [ADR 0055](0055-optional-exercise-practice.md) and never schedule Reviews under [ADR 0056](0056-track-exercises.md).
