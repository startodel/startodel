# 39. Present due Reviews on the learner's calendar day

## Status

Accepted.

## Context

[ADR 0009](0009-mastery-and-leitner-reviews.md) schedules `dueAt` as an instant, adding elapsed 24-hour days to the time of the result. The Reviews page, the dashboard strip and the upcoming table group those instants by calendar date, but the due list used a timestamp comparison: a Topic was due only when `dueAt` was already in the past. A Review scheduled for later today therefore appeared in the 7-day strip and the upcoming table, while the due list was empty.

Display and grouping also used the UTC calendar date (`toISOString().slice(0, 10)`), not the learner's local day. That is invisible mid-morning in Europe, but it splits the wrong day around local midnight.

## Decision

A Review is due when the calendar date of `dueAt` in the learner's time zone is today or earlier. Later today is due. Tomorrow in that zone is upcoming. Every surface that lists, counts, or prioritises due Reviews uses this definition: the due list, the 7-day strip, the upcoming table, dashboard and progress counts, Next Step, and Grill topic ordering.

The scheduler itself is unchanged. It still stores `dueAt` as an elapsed-interval instant.

The shared helpers live in `@startodel/core` (`calendarDay`, `startOfNextLocalDay`, `isReviewDue`). Due rows have `dueAt` strictly before the start of tomorrow in the learner's zone. The 7-day strip uses the same exclusive bound at the start of the seventh local day after today.

The learner's IANA time zone is the `startodel_timezone` cookie, written from the browser's `Intl` resolved zone, the same way the language preference is stored. Signed-in HTTP requests may also send `X-Time-Zone`; the server validates the value as an IANA zone and falls back to UTC when it is missing or invalid. After the cookie exists, SSR and the client use the same zone. On the first visit the due list is computed in UTC until the client writes the cookie and refetches. Agent credentials have no browser zone, so MCP due lists stay in UTC unless a later profile field carries one.

The Review queue carries the calendar day and time zone used to select its rows. SSR and hydration use that same response for the due list, overdue markers and 7-day strip. At local midnight, and when a tab becomes visible or regains focus on a different day, the page fetches the queue again. The strip and list advance together when the new queue arrives.

## Consequences

A Topic reviewed yesterday with a one-day interval is due all of the following local day, not only after 24 hours have elapsed. Owners can start that Practice Quiz in the morning. Existing tests that schedule a Review 24 hours ahead still treat it as upcoming, because that instant falls on the next calendar date in ordinary time zones.
