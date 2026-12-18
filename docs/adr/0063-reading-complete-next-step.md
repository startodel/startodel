# 63. Acknowledge a reading-complete Track

## Status

Accepted. Refines the last Next Step in [ADR 0040](0040-active-track-next-step.md).

## Context

After the last Lesson is read, and nothing is due today, the dashboard used the same Next Step as a Track whose unread Lessons are all blocked. The copy asked the learner to check prerequisites and offered an agent prompt as the only action, including when no agent was connected. The Track page used the same finished state to say the Track was complete while optional Exercises were still open.

## Decision

Keep Mastery, reading and practice independent. Optional Exercises do not gate Track completion. [ADR 0035](0035-unlock-on-completion.md) [ADR 0055](0055-optional-exercise-practice.md)

When the Next Step would otherwise only offer to plan:

- If any Lesson is still unread, keep the blocked message. That is the case where unread Lessons exist and none are unlocked.
- If every Lesson is read, acknowledge that. Link the next Review shown on the calendar. When an optional Exercise is still open, the primary action opens that practice. Otherwise it opens a public Track. An agent prompt that plans the next Track is a secondary action, and only after an agent is connected.

On the Track page, “All Lessons read” is the headline while any optional Exercise is still open, with that count beside it. “Track complete” remains for a Track whose Lessons are read and whose optional Exercises are all closed, including a Track that has none.

## Consequences

The dashboard, the Next Step API and `get_guide` share the `complete` kind. A Review due today still comes first. Solving or revealing an Exercise does not change the reading state, the Review schedule or Mastery.
