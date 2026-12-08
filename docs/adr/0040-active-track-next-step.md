# 40. Keep the Next Step in the active Track

## Status

Accepted.

## Context

A learner returning to a course could see an unrelated Review in place of its next Lesson. The dashboard and the external agent also chose their Next Steps independently, so they could send the same learner to different Topics.

## Decision

The active Track is the Owner's most recently studied Track whose Track Graph offers an unread Lesson or has the action `awaiting_author`. Active Enrollments and authored Tracks qualify. For an Enrollment, use the author’s member Lessons and the learner’s reads and same-slug ReviewItems. Rank Tracks by the latest Lesson read among their member Topics, then by creation time and ID, newest first. Shared Topics can give multiple Tracks the same read time. Skip Tracks with no Lesson read and Tracks whose graph action is `finished`. A newly unlocked Topic keeps the Track active even before its first Lesson is written. [ADR 0035](0035-unlock-on-completion.md)

The Owner first completes onboarding, starts a first Track, or continues an open GrillSession, in that order. Once those steps are clear, choose the next action in this order.

1. With an active Track, choose its oldest due Review. A Review belongs to the Track when its Topic is a member, even if another Track shares that Topic.
2. When the active Track has no due Review, open the next unread Lesson from its Track Graph. For `awaiting_author`, open the Track and offer to have the agent write a Lesson for the unlocked Topic. If prerequisites block every unfinished Topic, open the Track to inspect them.
3. With no active Track, choose the oldest due Review across the Owner's Topics. If none is due, suggest an eligible Lesson, request a Lesson for a ready Topic that needs one, or offer to plan.

A Review is due through the end of the learner's current calendar day, including later today. Equal due times are ordered by Topic ID. [ADR 0039](0039-review-due-calendar-day.md)

## Consequences

The dashboard, Next Step API and `get_guide` use one decision for the primary action and the secondary link. With an active Track, the primary Review explanation counts due member Topics and the secondary link counts due Reviews outside the Track. The dashboard header counts all due Reviews. The dashboard offers a Continue Lesson action only when the graph supplies a Lesson. When a Review is the primary Next Step, that Continue control uses the secondary (outline) button variant so the Review call to action stays primary. A Track-scoped guide applies the decision within the requested Track.

The Lesson reader labels its primary action “Next: {destination}”. For an unread Lesson, a hint directly under Next explains that choosing it marks the Lesson read. A read Lesson shows its status beside the navigation. Opening a Lesson in a selected Track scopes the decision to that Track. The reader previews the pending read when choosing the destination, then refreshes the Next Step after marking and opens it immediately. This includes a Review that became due when the Topic was completed. A finished graph with no due Review leads back to the Track, or to the Topic for a standalone Lesson.
