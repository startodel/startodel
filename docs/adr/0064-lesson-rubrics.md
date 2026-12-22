# 64. Bind Lesson rubrics to the inspected content and Track Audience

## Status

Proposed

## Context

A whole-Track grade can hide a weak Lesson. An edit followed by a partial green audit used to make an earlier grade look current. A shared Lesson can also suit one Track Audience and leave another behind.

## Decision

Store one Owner-only rubric per Lesson per Audit Run. Use the latest recorded assessment on that Track, including in an open run, as for Block Audits. Validate the original Lesson revision and a canonical hash under lock. The hash includes the Lesson Flow Audit input, ordered Block IDs, summary, Terms, identity, language and placement. Shared context covers Track identity, original text and revision, language, sources, ordered Topics with their objectives and revisions, and prerequisite edges.

Require a cited distinction and a changed case with expected reasoning even for high grades. Require a short, distinct observation citing a Block or transition for every axis. Scores below 4 also need a concrete correction. Grade the Lesson’s own check for understanding. Track Exercises retain their own lifecycle.

Pin a whole-Track snapshot when the run starts. Include all Lesson hashes and independent Track Exercise IDs, positions and revisions. Require a matching snapshot and green audits to present a whole-Track grade as current.

## Consequences

Old runs remain readable. A grade with no verifiable snapshot stays historical. Only current Lesson rubrics expose scores and enter summaries. An ordered chain of original Lesson IDs, positions and revisions propagates through prerequisite edges. A Lesson edit invalidates later Lessons in its Topic and all Lessons in transitive dependent Topics. Earlier Lessons and independent branches keep their grades. A dependency between Topics needs a prerequisite edge to participate in this chain. The whole-Track snapshot still covers all originals. Translation edits do not alter these grades or inherit them. A shared context edit requires reassessment across the Track. Agents can repeat inspection, correction and grading without an approval step. Validation checks structure and citations. Editorial scores alone cannot establish what learners understood. The Invite Gate is unchanged.

## Amendment for flagship readiness

Use the original Lesson assessments and latest graded whole-Track snapshot already loaded by the scorecard’s repeatable read. Require green Topic and Track flows and a current score of at least 4 (strong) for every axis at both scopes. A 5 (reference) confers no bonus. An average could conceal a gap in a prerequisite. Keep all seven technical dimensions and cap the overall score at 94 for missing, stale or weak rubrics, just below flagship. Expose all editorial issues in prerequisite order, lowest observed score first among available Topics, independently of the 20-action preview. Language synchronization requires availability, visibility, freshness and coverage of learner-facing fields. Neither rubric scope covers translated wording.
