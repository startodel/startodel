# 68. Preserve a blind response through adjudication and repair

## Status

Proposed

## Context

A new Lesson grade can hide a missing inference. A corrected question can also change the result without any change in teaching. Authors need to distinguish these events and resume a review after the original [reading](0066-lesson-review-view.md) is no longer available.

## Decision

Keep one append-only [evidence register](../agent-guide/11-content-audit.md#freeze-the-first-response-and-follow-a-repair) per owned Track until Track deletion. Use the same Track and dependency locks as [probe validity](0067-probe-validity.md). Assign ordinals under lock. Bind each event and retry to the Owner, Track and exact case. Keep one verbatim first response, its ordered observations, validated projected spans and their source locations. Append judgments separately. A later objection can suspend a measurement. Partial readings cannot establish absence.

A question revision retests unchanged material. A teaching repair must change the named visible Block or transition in the same reading language. Create fresh proposals atomically with the repair, retaining the original part, priors and boundary. Test the original failed condition and a distinct held-out variation. Derive recheck status on read from the latest repair and its current, independently challenged cases. Reconstruct the reading and verify commitments in one snapshot. Keep the earlier judgments and attempts, including contrary findings. No score, Audit Run or Flag can rewrite them.

## Consequences

The author controls dispatch. The server verifies submitted identities, ordering and spans. It cannot observe an earlier criteria reveal outside the register, attest reviewer independence, establish semantic equivalence or measure learning. The agent must preserve the first answer and judge those limitations. The register has no effect on Track Exercises, learner state or publishing.
