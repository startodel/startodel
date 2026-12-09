# 47. First-party traffic and signup attribution

## Status

Accepted. Extends [ADR 0046](0046-platform-owner-tools.md).

## Context

A Platform Owner needs to know which landings lead to signups and learning. Existing User, credential, Track, Enrollment and Lesson Progress records provide the account milestones. Historical landings have no corresponding records.

## Decision

Count a Page Visit when Nitro serves a successful HTML document for a GET request accepting HTML. Middleware reads the request through the same client IP resolver as the sign-in rate limiter, including its `TRUST_PROXY_IP` setting. The response hook checks the status and content type before writing. This counts a landing even with JavaScript disabled and requires no beacon, cookie or browser storage. Client-side navigation and requests served entirely from a browser or upstream cache never reach this hook. Exclude API, MCP, OAuth, discovery, provider callbacks, static assets, prefetches, missing user agents and common crawler, preview and headless agents.

Store the timestamp, path without query, external HTTP(S) referrer host, device class and trimmed UTM source, medium and campaign (up to 128 characters each). Use the user agent to classify mobile, tablet or desktop. Hash an unambiguous encoding of a random 256-bit salt, client IP, user agent and request host with SHA-256. Store only the hash on the visit. A Page Visit has no User or Session reference.

Keep one PostgreSQL row shared by all replicas. The first visit of a new UTC day atomically replaces the previous salt and removes visits older than 13 calendar months at the start of that UTC day. The write path handles cleanup when traffic resumes after inactivity. The row also preserves the first collection timestamp after the earliest visits expire. Only the current UTC day's salt is eligible for hashing. No application instance caches salts or retains a salt history.

At creation of a User by email, GitHub or Google, copy the earliest matching Page Visit of that UTC day into a one-to-one Signup Source in the same transaction. Copy only its path, referrer host and UTM fields. A separate table keeps optional attribution out of account and Session reads and cascades on User deletion. Later sign-ins and account linking preserve the original result. Users without a match, including pre-collection Users, have no Signup Source.

## Consequences

- A Daily-unique Visitor counts once per UTC day. Summing daily counts over a week or month can count a returning person several times. A shared browser and network can represent multiple people. Attribution requires the same browser identity, network address, host and UTC day.
- `get_traffic` counts visits and Daily-unique Visitors for the period. Source precedence is `utm:<utm_source>`, a foreign `referrer:<host>`, then `direct`. Interpret the configured public origin’s host and its www/apex counterpart as direct at read time. Recording and stored raw facts stay the same. A visitor can appear under multiple sources or paths in a breakdown. Daily and Monday-start weekly series contain the buckets with observed visits. The overview uses rolling 7- and 30-day windows.
- `get_acquisition_funnel` assigns each visitor-day to its earliest landing source. Clip the start of both visitor and signup populations to the first collection instant, and report it as `periodStart` (null and empty populations if collection has never begun). Count signup, any retained Connection or MCP Token, any authored or joined Track and Activation. Only the signup cohort can exclude Platform Owners. Each account step requires all preceding account milestones in any order. Unmatched signups count under `unattributed`. Return account and visitor counts with the rate conventions of [ADR 0048](0048-platform-owner-learning-outcomes.md).
- Both reports accept an inclusive UTC date or the last N UTC calendar days including today, defaulting to 30 days. `collectedSince` is the first Page Visit or null. No visits or account events are synthesized. The 13-month history limit and deletion of account or learning records can reduce historical totals.
