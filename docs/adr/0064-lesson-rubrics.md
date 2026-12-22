# 64. Bind Lesson rubrics to the inspected content and Track Audience

## Status

Proposed

## Context

A whole-Track grade can hide a weak Lesson. An edit followed by a partial green audit used to make an earlier grade look current. A shared Lesson can also suit one Track Audience and leave another behind.

## Decision

Store one Owner-only rubric per Lesson per Audit Run. Use the latest recorded assessment on that Track, including in an open run, as for Block Audits. Validate the original Lesson revision and a canonical hash under lock. The hash includes the Lesson Flow Audit input, ordered Block IDs, summary, Terms, identity, language and placement. Shared context covers Track identity, original text and revision, language, sources, ordered Topics with their objectives and revisions, and prerequisite edges.

Require a cited distinction and a changed case with expected reasoning even for high grades. Require a cited gap and correction for each score below 4. Grade the Lesson’s own check for understanding. Track Exercises retain their own lifecycle.

Pin a whole-Track snapshot when the run starts. Include all Lesson hashes and independent Track Exercise IDs, positions and revisions. Require a matching snapshot and green audits to present a whole-Track grade as current.

## Consequences

Old runs remain readable. A grade with no verifiable snapshot stays historical. Only current Lesson rubrics expose scores and enter summaries. A Lesson edit leaves unrelated grades intact. A shared context edit requires reassessment across the Track. Agents can repeat inspection, correction and grading without an approval step. Validation checks structure and citations. Editorial scores alone cannot establish what learners understood. The Invite Gate and scorecard policy are unchanged.
