# 35. Unlock Topics on completion

## Status

Accepted. Revises the completion and prerequisite rules in [ADR 0013](0013-mastery-auto-raise.md). [ADR 0055](0055-optional-exercise-practice.md) removes Exercise Attempts as evidence for Mastery and Review scheduling while preserving completion and prerequisites.

## Context

An Owner could read every Lesson in a Topic and lose the next step because one Quiz Attempt was partially correct. A Topic with only reading material could block its dependents indefinitely.

## Decision

A Topic is complete when it contains at least one Lesson and the Owner has marked every Lesson read. Every incoming TopicEdge must have a satisfied source, including sources outside the Track. A source satisfies a prerequisite if it is complete or has Mastery 2 or higher. This preserves existing access through Mastery, including when a Topic has no Lessons or gains a new Lesson. Reading alone always suffices.

A Track is finished when it contains at least one Topic and every member Topic is complete. In Track order, the next action opens the first unread Lesson of the next ready Topic. An empty Topic already satisfying a prerequisite through Mastery can be skipped to continue studying its dependents. An unfinished Track with no Lesson available at its next step waits for authoring.

## Consequences

The Track, Dashboard and Lesson reader compute progress from the Owner's current Lesson Progress and Mastery. Existing Owners see the new path on their next read request. Quiz Attempts provide evidence for automatic Mastery 2 under [ADR 0013](0013-mastery-auto-raise.md). Exercise assessments update the Practice Queue independently of Mastery and Reviews under [ADR 0055](0055-optional-exercise-practice.md).

The Lesson reader shows “Lesson read” and names any Topics unlocked by that read. A pending Quiz takes precedence over the Topic completion detail in this status line. The learner can continue with any score. The [Lesson reader rule](0040-active-track-next-step.md#consequences) continues to the following Lesson and offers a due Review separately.
