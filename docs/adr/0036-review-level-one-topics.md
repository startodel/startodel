# 36. Review complete Topics at Mastery level 1

## Status

Accepted

## Context

Reading every Lesson completes a Topic and satisfies that prerequisite for its dependents. It also earns Mastery level 1. Previously, a learner who finished reading with a partially correct Quiz Attempt could move on without seeing that Topic in Reviews. [ADR 0013](0013-mastery-auto-raise.md) · [ADR 0035](0035-unlock-on-completion.md)

## Decision

The Track header counts completed Topics. Each Topic shows its own Mastery level.

Enroll a complete Topic at level 1 in Review Box 0, due immediately, when at least one of its Lessons contains a Quiz question. The Mastery write and enrollment share a transaction. A migration backfills eligible Topics. Reading the Owner's due Reviews or due count also creates any missing ReviewItems, including when a Quiz was added after the last Lesson was read. Enrollment preserves the existing schedule for each Owner and Topic.

The Practice Quiz covers all Quiz questions in the Topic. A perfect score earns a strong Verdict, raises Mastery from 1 to 2 and advances the Review Box on its usual interval. A partial or weak Verdict at level 1 schedules another Practice Quiz in 24 hours so the learner can try again the next day. Partial keeps the current box and weak returns it to Box 0. [ADR 0014](0014-review-practice-and-ui-answers.md)

## Consequences

The existing Reviews page, Dashboard and due count surface this Practice Quiz. A level-1 Topic without Quiz questions stays out of automatic enrollment until it qualifies. A Topic that first qualifies at level 2 or higher still enters Box 0 with its first Review due in 24 hours. [ADR 0031](0031-exercise-attempts-and-review-enrollment.md)
