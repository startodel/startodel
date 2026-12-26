# 82. Show structured details when a Board item is selected

## Status

Proposed

## Context

An Agent sometimes needs a worked example, a sequence of checks or a code sample to explain one node or edge. Putting everything in the caption makes a Board hard to scan. A focus step should always show the current explanation of its target.

## Decision

Keep the v1 label and explanation as the title and lead. Give shared node and edge content an optional ordered array of strict paragraph, list and code blocks. The [operation reference](../agent-guide/references/board-operations.md#visible-content) defines normalization and limits. Render text with Vue interpolation and native elements in the inspector, focus view and publication preview. Retain inspector scrolling, focus continuation pages and the existing canvas footprint. The optional language caption selects the Lesson reader’s syntax colors when supported. If highlighting is unavailable, show the original plain text. There is no markup interpretation, linking, execution or source retrieval.

Use the [content edit clock](0076-board-element-edits.md) for a whole array replacement or explicit null to clear. Omission preserves details, including when the Owner edits the title or lead. Store absence by omitting the key. An edit inverse restores the previous editable content including absence, preserving the private note and independent geometry. The Agent and Session scene see the visible fields plus evidence kind. The [publication projection](0073-board-publications.md) selects each public field explicitly. Its digest covers all visible blocks, and Lesson pins continue to resolve only their issued snapshot.

Advance [private claim review](0080-board-claim-reviews.md) to `board-claims/v2`. Review the whole visible claim including block order, list order, language and literal code. Include details in the node or edge subject, both endpoints of an edge and the target of a step. Keep layout and presenter notes outside the identity. Earlier findings remain stored and appear stale, including on unchanged plain items, because the policy changed. Source reading remains unattested. Findings have no effect on publication.

## Consequences

Plain v1 drafts, snapshots and publication digests retain their original representation. Existing limits still apply to the Board, batch, stored edit inverse and review subject. No SQL change or backfill is required. Use a [two-phase release](../deploy.md#rolling-out-board-details). Ship compatible readers first and require a separate reviewed change to enable writes. Until then, the shared Board transaction rejects explicit detail patches, removals or undo that would change details, and new publications containing them. Exact replays return the earlier receipt without writing. The MCP catalog reports the current phase. Clearing the draft cannot remove a previously issued snapshot or receipt.
