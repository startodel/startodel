# 57. Optional home start

## Status

Accepted. Supersedes the onboarding gate in [ADR 0040](0040-active-track-next-step.md) and the questionnaire consent step in [ADR 0030](0030-terms-acceptance-history-and-published-terms-version.md). [ADR 0062](0062-shared-sign-in-return.md) returns header sign-in on a shared Track or Lesson to that page without starting the Track.

## Context

Sign-up from a Russian page could open the English Onboarding Questionnaire. Provider sign-in chose the language only from the `startodel_language` cookie. That cookie was written by a Vue watcher, which does not flush before the browser navigates to `/auth/github` or `/auth/google`. The callback then sent a new User to the unprefixed dashboard, and the session middleware sent them to `/onboarding`. The focus layout hid the language switcher once a User was signed in, and the first questionnaire stayed disabled until goals, a stack, a grade and two consents were set. A viewer could not switch language and could not finish.

The questionnaire also asked what the learner wanted before they had seen the product. A person who arrived from someone else's Track was stopped on the way there.

## Decision

Do not require the Onboarding Questionnaire. Remove `/onboarding` and `/onboarding/connect`. Old paths redirect to the dashboard in the same locale. Keep stored Profile answers and `onboardedAt`. Do not migrate or delete them. The Next Step no longer waits on `onboardedAt`.

A User who signs in from a Track start link goes to that Track. A User with no Track sees two paths on the dashboard, inside the app layout: connect an agent at `/settings/connect`, or open a ready-made Public Track. The language switcher stays in the app shell and on focus pages.

When provider sign-in starts, store the language of that page when the Referer is a page on the configured public origin (`/`, `/ru`, or a known route under either). That comparison uses the public callback origin, so an https Referer still matches when the proxy presents the request as http. A Referer from another origin, an unknown path, or a value that is not a URL does not set the cookie. The callback still honors a cookie it already received. Browser language headers have no effect.

`/api/me` does not report `onboarded`. The column stays for the signup funnel and for `get_guide` state. It is not a gate.

Terms Acceptance stays on publication. The questionnaire no longer records it. Historical onboarding acceptance rows stay.

## Consequences

New accounts are not counted by the signup funnel's onboarding step, which still reads `onboarded_at`. Agents read stored Profile fields when present and do not ask the learner to complete the retired form. `markOnboarded` on `update_profile` is ignored.
