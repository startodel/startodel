# 48. Platform Owner reports on learner study and Learning outcomes

## Status

Accepted. Extends [ADR 0046](0046-platform-owner-tools.md) and [ADR 0047](0047-first-party-traffic.md).

## Context

A Platform Owner may author most of the content, study it and operate the site with a connected agent. Counting the operator alongside learners can hide whether anyone else studies a Track. An Enrollment records access. A read or an attempt supplies evidence of study.

## Decision

**Population.** Account reports default to `excludeOwners: true` using the same allowlist that grants access. Exclude Platform Owners as actors from User, activity, Enrollment, assessment, Mastery, Review, GrillSession and credential counts. In overview and content health also exclude their authored Tracks, Topics, Lessons, Blocks, Audit Runs, Block Audits and Invite Codes from content and authoring totals. Count other learners’ study on every Track, including those authored by Platform Owners. Each report echoes the applied filter in `ownersExcluded`, even when the allowlist is empty. Passing false includes everyone.

**Traffic and acquisition.** Page Visits have no User. The overview traffic block, `get_traffic` and the acquisition visitor step therefore include Platform Owner visits. The traffic Tool takes no exclusion flag and returns `ownersExcluded: false`. In acquisition the flag applies to the signup cohort. For both visitors and signups, begin at the later of the requested UTC start and the instant collection began. Return that instant as `periodStart` alongside `collectedSince`. With no collection both timestamps are null, counts are zero and rates are null. At read time treat the public origin’s host and its www/apex counterpart as direct referrals. An explicit UTM source still takes precedence.

**Rates and Activation.** Activation is a User’s first retained Lesson read. Both funnels name the step `activated` and require the preceding account milestones. Growth counts Activation on the date of the read. The signup funnel can therefore count fewer activated Users than growth. In both funnels, `rateFromPrevious` divides by the preceding count and `overallRate` divides the final count by the first. Rates are fractions from 0 to 1, with null for a zero denominator. Unmatched signups or a shared browser can produce more accounts than visitor-days. When the numerator exceeds that denominator, return the counts and a null rate.

**Learning outcomes.** Use inclusive UTC calendar days through the instant of the report, defaulting to 30. Count Quiz Attempts in the window, overall and by Monday-start UTC week with attempts. Clip partial weeks to the window. Answers include submitted entries (including gaps) and Re-asks attached to those attempts. Report Re-asks and correct Re-asks separately. Quiz accuracy divides summed first-response correct by summed total. Count Exercise Attempts by self-assessment, including unassessed attempts. Report current Mastery rows by level 0–4 and distinct learners with rows. Count Review results by Verdict in the window. Count current ReviewItems, those due at or before now and the subset due more than 24 hours ago. Completed results and outstanding items have different populations and supply no completion rate.

For Users who signed up in the window, measure return on UTC day 1 and on any UTC day 1–7 or 1–30 after signup. For each horizon, a User is eligible once signup date plus that many days is today or earlier. Divide distinct eligible Users with activity in the interval by all eligible Users. Use the overview’s activity evidence. Lesson reads retain the first and latest timestamps per Lesson, and MCP use retains the latest timestamp per credential. These observations can undercount earlier return days.

**Learner study.** Report one row per authored Track or Enrollment, including left and revoked Enrollments with flags. The window applies to study counts and the latest study time. Track sizes describe current membership. Count each retained Lesson read once, Quiz Attempts with their first-response score and Exercise Attempts. Shared Lessons can contribute to multiple Tracks for a learner. An Exercise Attempt naming a Track contributes only to that Track. Include a Topic in the row only with study evidence in the window. Expose Track and Topic titles only when that row describes a Public or Invite Track. Return no personal identifiers, answers or private titles.

Order learner/Track rows by latest study, inactive last. Apply the row limit (default 20, maximum 100), then number displayed learners from one in signup order with an internal tie-breaker. Numbers identify learners only within a response. Before the limit, count distinct learners with any Lesson read or attempt in the window, and distinct enrolled learners (including former learners) with none anywhere.

**Top Topics.** Rank the ten Topics with the most distinct learners who read a Lesson or attempted a Quiz or Exercise in it. Count distinct learner/Lesson read receipts and attempts across all retained history, once per Topic regardless of how many Tracks share it. Break ties by reads, then attempts, then Topic ID internally. Include Topics with activity even if private, with a null title unless currently shared in a Public or Invite Track.

## Consequences

An agent can distinguish accounts, access, observed study, assessment scores and return visits. These measures describe recorded behavior. They cannot establish that studying a Track caused an improvement. Deleted records and overwritten timestamps limit retrospective analysis.
