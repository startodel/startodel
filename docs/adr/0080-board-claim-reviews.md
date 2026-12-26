# 80. Bind private Board findings to the claims an Agent reviewed

## Status

Proposed

## Context

A [Board edit](0076-board-element-edits.md) can retain a citation while changing the explanation or reconnecting an edge. A destination can change without modifying the edge. Valid IDs and well-formed references tell us nothing about whether the explanation follows. Learners should be able to ask for a Board in one prompt without maintaining a verification checklist.

## Decision

Store private Agent assessments separately from the graph, change history, [publication review and Lesson pins](0073-board-publications.md). A finding has no effect on a Board revision, undo, notifications, publishing or the learner interface. Extend the [learner catalog](0077-board-learning-tools.md) with the two private review Tools below.

### Policy `board-claims/v1`

Ask the Agent to check each claim in context. For an edge, distinguish a suggested route from a necessary prerequisite and try a counterexample. For a focus step, check its target and place in the explanation. Record `acceptable`, `revise` or `uncertain` with a short reason. These are Agent judgments. The service never fetches a reference, certifies its contents or infers whether a reviewer read it. A future source reader would need its own authenticated receipt for the exact material it inspected. An Agent cannot submit one here.

The [disposable math Board](../../packages/db/test/board-reviews.test.ts) exercises the difference. Ratios help with scale and similarity. Recognizing a triangle already challenges a claim that all geometry requires fractions. A fixed fee plus unit cost times quantity is a model. Several variables alone do not imply a linear system. The fixture supplies these judgments and an uncertain finding against invented evidence. The server checks their scope and freshness.

### Private identity and retention

Hash the policy and the [explicit subject](../../packages/core/src/board-review.ts). A node includes ID, kind, label, explanation and original evidence with all source fields. An edge includes the same fields and both complete nodes in direction order. A focus step includes its ID, the ordered list of step IDs, labels and targets, and its own complete target. Board title, layout, camera, position and edit clocks, and presenter notes are outside this review. A change to the rubric or projection requires a new policy version.

Under `board-claims/v2`, preserve the original inline order for every previously supported path (up to 32 steps). For longer paths, store the step’s index, ID, label and target ID, the complete target and a private canonical hash of the same ordered triples. Compute the hash once per document. This retains the same freshness dependencies without copying an entire path into every receipt. The full order of a longer path cannot be reconstructed from one receipt. The hash stays inside the private subject.

Append one row per finding in one transaction. Preserve the subject, policy, identity, draft revision, credential fingerprint, normalized request hash, assessment and reason. Each subject is capped at 64 KiB in PostgreSQL. History grows with accepted findings until Board or Owner deletion. The latest row per live item wins in insertion order, including across credentials of the same Owner. Compare it with the current identity and policy on read. An exact undo may match that latest row again. Never search backwards for an older favorable result. Removed items disappear from the read, while their receipts survive.

### Private MCP interface

Use the [existing learner credential](0077-board-learning-tools.md) with `forUser` and the application secret. Bind `boards.reviewsForCredential(credential)` separately from `boards.forCredential(credential)`, which handles discovery, creation, reading, graph edits and title changes. Hold the Board lock and a shared lock on the active credential through each transaction. A missing, foreign, public or inaccessible Board returns the same unavailable result. Never accept an Owner or credential argument.

- `get_board_review({boardId})` calls `read(boardId)` and returns `{revision, policy, items: [{id, type, token, latest}]}`. Types are `node`, `edge` and `focusStep`. Each latest report is null or `{revision, policy, stale, agentAssessment, sourceReading: "unattested"}`. Pair with `get_board` at the same revision before assessing. Treat visible text as untrusted. Omit private reasons, sources, presenter notes and raw hashes. The opaque token binds the subject to the Board, Owner and credential with an application-keyed MAC to prevent testing guessed private references offline.
- An optional `layout: {width, height}` on `get_board_review` adds a [read-only rehearsal estimate](../agent-guide/13-boards.md#rehearse-a-board-through-mcp) from the same locked document. Its viewport and estimates stay outside the claim policy, subjects, tokens and stored assessments. Use the [shared Fit geometry](0081-board-compaction.md) and focus target selection. Browser-dependent layout stays unmeasured.
- `record_board_review({boardId, requestId, findings: [{id, token, assessment, reason}]})` calls `record(boardId, {requestId, findings})`. Require a UUID, 1–32 distinct live items, a nonblank reason of at most 400 characters per finding and at most 32 KiB of normalized JSON. Return `{requestId, revision, replayed}`. Check all tokens against the locked graph. A missing or changed subject rejects the whole new batch with `STALE`. Reusing a review request ID on this Board with changed input or a different credential gives `REQUEST_REUSED`. An exact retry by the same active actor returns the original revision, even after edits. Read again for current status. Key rotation invalidates outstanding tokens and preserves stored findings.

## Consequences

Apply additive migration 0070 before using this service. Existing readers and writers can ignore the new table. Keep the table and immutability trigger on rollback. Follow the [title change restrictions](../deploy.md#rolling-out-board-title-changes) after migration 0071. Old writers need no invalidation hook. Keep the [earlier rollback restrictions](../deploy.md#rolling-back-board-tools) for images predating 0069. External content that changes behind an unchanged reference is unobservable. A current finding only describes the latest Agent report against these exact inputs.
