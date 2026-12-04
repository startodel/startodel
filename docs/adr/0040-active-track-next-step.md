# 40. Keep the Next Step in the active Track

## Status

Accepted.

## Context

A learner returning to a course could see an unrelated Review in place of its next Lesson. The dashboard and the external agent also chose their Next Steps independently, so they could send the same learner to different Topics.

## Decision

The active Track is the Owner's most recently studied Track whose Track Graph offers a Lesson. Both Forks and authored Tracks qualify. Rank Tracks by the latest Lesson read among their member Topics, then by creation time and ID, newest first. Shared Topics can give multiple Tracks the same read time. A Track with no Lesson read, or with a graph action of `finished` or `awaiting_author`, is ineligible. A newly unlocked Topic is resumable as soon as the graph offers its first unread Lesson. [ADR 0035](0035-unlock-on-completion.md)

The Owner first completes onboarding, starts a first Track, or continues an open GrillSession, in that order. Once those steps are clear, choose the next action in this order.

1. With an active Track, choose its oldest due Review. A Review belongs to the Track when its Topic is a member, even if another Track shares that Topic.
2. When the active Track has no due Review, open the Lesson from its Track Graph.
3. With no active Track, choose the oldest due Review across the Owner's Topics. If none is due, suggest an eligible Lesson, request a Lesson for a ready Topic that needs one, or offer to plan.

A Review is due through the end of the learner's current calendar day, including later today. Equal due times are ordered by Topic ID. [ADR 0039](0039-review-due-calendar-day.md)

## Consequences

The dashboard, Next Step API and `get_guide` use one decision for the primary action and the secondary link to due Reviews outside the active Track. The link carries the number of those Reviews. The dashboard's Continue action uses the same Track and Lesson as the graph. A Track-scoped guide applies the decision within the requested Track.
