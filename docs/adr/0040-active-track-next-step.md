# 40. Keep the Next Step in the active Track

## Status

Accepted. The requirement to finish onboarding before any other Next Step is superseded by [ADR 0057](0057-optional-home-start.md). When no Lesson or Review is ready, [ADR 0062](0062-reading-complete-next-step.md) separates a reading-complete catalog from a blocked one.

## Context

A learner returning to a course could see an unrelated Review in place of its next Lesson. The dashboard and the external agent also chose their Next Steps independently, so they could send the same learner to different Topics.

## Decision

The active Track is the Owner's most recently studied Track whose Track Graph offers an unread Lesson or has the action `awaiting_author`. Active Enrollments and authored Tracks qualify. For an Enrollment, use the author’s member Lessons and the learner’s reads and same-slug ReviewItems. Rank Tracks by the latest Lesson read among their member Topics, then by creation time and ID, newest first. Shared Topics can give multiple Tracks the same read time. Skip Tracks with no Lesson read and Tracks whose graph action is `finished`. A newly unlocked Topic keeps the Track active even before its first Lesson is written. [ADR 0035](0035-unlock-on-completion.md)

The Owner starts a first Track, or continues an open GrillSession only while it has no questions yet or a question is unanswered or unjudged, in that order. A session whose every question is judged stays open until the learner finishes it, and the Next Step moves on. Once those steps are clear, choose the next action in this order.

1. With an active Track, choose its oldest due Review. A Review belongs to the Track when its Topic is a member, even if another Track shares that Topic.
2. When the active Track has no due Review, open the next unread Lesson from its Track Graph. For `awaiting_author`, open the Track and offer to have the agent write a Lesson for the unlocked Topic. If prerequisites block every unfinished Topic, open the Track to inspect them.
3. With no active Track, choose the oldest due Review across the Owner's Topics. If none is due, suggest an eligible Lesson or request a Lesson for a ready Topic that needs one. If unread Lessons exist and none are unlocked, ask the learner to check prerequisites. If every Lesson is already read, follow [ADR 0062](0062-reading-complete-next-step.md) instead of treating that as a blocked Track.

A Review is due through the end of the learner's current calendar day, including later today. Equal due times are ordered by Topic ID. [ADR 0039](0039-review-due-calendar-day.md)

## Consequences

The dashboard, Next Step API and `get_guide` use one decision for the primary action and the secondary link. With an active Track, the primary Review explanation counts due member Topics and the secondary link counts due Reviews outside the Track. The dashboard header counts all due Reviews. The dashboard offers a Continue Lesson action only when the graph supplies a Lesson. When a Review is the primary Next Step, that Continue control uses the secondary (outline) button variant so the Review call to action stays primary. A Track-scoped guide applies the decision within the requested Track.

In the Lesson reader, “Next” continues the reading sequence. It opens the following Lesson in the same Topic, even on a reread. At the end of the Topic it opens the first unread Lesson offered by the selected Track Graph after applying the read. Without an explicit Track, the reader uses the first membership shown in its breadcrumbs. A blocked, unwritten or finished graph leads back to the Track. A standalone Lesson continues within its Topic and returns there after its last Lesson.

The footer offers the oldest due Review in this Track as a secondary action, including a Review due on completing the current Topic. A standalone Lesson offers only its own Topic’s due Review. For an unread Lesson the reader previews both actions, records the read when the learner chooses one and refreshes its destination before navigating. On the first read in an Enrollment this can supply the Practice Quiz URL after the learner’s same-slug Topic is created. The short Next button has a separate destination line and an unread Lesson has a mark-as-read hint. This lets a learner keep reading across a Topic boundary while retaining the option to practise. Onboarding, GrillSessions and Review priority still govern the dashboard, Next Step API and `get_guide`.
