# 79. Resize Board cards in the Owner’s Session

## Status

Proposed

## Context

An Owner needs more space for a card while an Agent is working on the explanation. The two edits should compose. The same geometry drives connections, placement, focus steps and published versions.

## Decision

Add `{ "op": "resizeNode", "id": "plan", "width": 396, "height": 242 }` to [Session graph batches](0076-board-element-edits.md). Require integer width 192–1024 and height 96–768 in Board coordinates. The bounds include every existing silhouette. Measure pointer deltas at the initial zoom. North and west handles also submit a `moveNode` in the same revision when the top-left corner changes. Cancelled gestures and unchanged dimensions submit nothing.

A v1 node without `size` uses its native footprint. A saved `size` overrides both dimensions even after a kind change or reconnection. Keep its private `sizeChanged` revision independent of position and content. Reject a stale resize or removal, and reject a second resize of the same card in one batch. The previous optional size goes in the existing extended inverse. [Undo](0072-selective-board-undo.md) restores only the touched fields and stamps the new revision even when returning to automatic sizing. Undo cannot remove a resized addition or overwrite a later size. A restored card starts a fresh lifetime.

Use the existing actor-bound receipts, lock and [revision events](0071-board-revision-events.md). The [Agent](0077-board-learning-tools.md) can read dimensions and place new cards around them. Only the Session can supply geometry. Project only width and height for an explicit size in a [published version](0073-board-publications.md). A Lesson pin inherits that immutable geometry.

## Consequences

Existing JSON and review hashes remain unchanged. No backfill or new table is needed. The current document and inverse byte limits still apply. Strict readers on previous images require a [coordinated rollout](../deploy.md#rolling-out-board-card-sizes). Resizing never moves neighboring cards. The Owner can still deliberately overlap them.
