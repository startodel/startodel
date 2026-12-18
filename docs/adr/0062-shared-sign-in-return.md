# 62. Return header sign-in to the shared Track or Lesson

## Status

Accepted. Extends the Track start return in [ADR 0057](0057-optional-home-start.md) and the public URLs in [ADR 0029](0029-public-track-urls.md) and [ADR 0037](0037-public-lesson-routing.md).

## Context

A signed-out reader of a shared Track or Lesson had two doors. Start Track carried the start intent, enrolled the learner and opened the first Lesson. The header Sign in link did not carry a return path, so the same reader landed on an empty dashboard.

The only path sign-in would reopen was `/t/{slug}?start=1` or its Russian form. That path is the enrollment intent, so it cannot also mean "bring me back to the page I was reading."

## Decision

`trackReturnTo` accepts only three internal shapes:

- a Public Track: `/t/{slug}` or `/ru/t/{slug}`
- a Public Lesson: those paths plus `/lessons/{id}`, where `{id}` is a UUID
- the Track start intent: `?start=1` on the Track path only

Anything else is rejected, including an external URL, a protocol-relative path, a Lesson path with `?start=1`, and any other query. Rejected values fall back to the dashboard.

On a shared Track or Lesson, the header Sign in link passes the current path through that check. It does not copy the start query or any other query. Start Track still links to the Track with `?start=1`. The home page and other public pages keep a Sign in link with no return path.

Coming back does not enroll the learner and does not mark the Lesson read. Enrollment remains the start intent, which the Track page runs after sign-in. A learner who already has an Enrollment and opens the public Lesson still follows [ADR 0037](0037-public-lesson-routing.md) into the workspace.

## Consequences

A reader who signs in from the header continues at the same Track or Lesson. A reader who uses Start Track still joins and opens the first Lesson. A crafted return target outside the three shapes opens the dashboard.
