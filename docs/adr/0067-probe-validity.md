# 67. Challenge a question before assessing teaching

## Status

Proposed

## Context

A question can supply its own answer or require facts no reader could infer. Either mistake can mislead a Track author evaluating a Lesson. Even a useful question can be compromised by revealing an answer key or later passage.

## Decision

Add three private Learning Tools for the [probe workflow](../agent-guide/11-content-audit.md#challenge-a-probe-before-assessing-teaching). Bind the exact open parts, audience assumptions, source targets and private rationale to one Owner, Track and [first reading](0066-lesson-review-view.md). The snapshot covers presentation and route. Also bind the versions of selected Translation rows, so replacing translated wording and restoring it invalidates a probe. An original Lesson rubric cannot identify that exposure.

Serialize batches on the owned Track, lock the route and overlays in stable order, and append proposals, ordered challenges and retry receipts atomically. A revision points to its predecessor. Challenges reference the committed version and advance a per-version ordinal. A dispute disables every packet for that version. Split off a contested extension and challenge the core separately. Preserve prior records until Track deletion.

Use separate versioned canonical hashes for requests, proposals, challenges and blind packets. Save only the private records, case IDs and commitments. Reconstruct the reading and verify a single eligible packet in one repeatable read. Expose numbered stems, allowed background and the learner projection with neutral instructions. Keep internal IDs and criteria out.

## Consequences

The author can resume without a human quality gate. Isolation is reported, and the checker judges meaning and competing interpretations. The server cannot establish independence or actual learning. A partial exposure cannot establish absence. Dispatch is read-only. This advisory workflow records no learner response and has no effect on progress, verification, grades, invitations or publication.
