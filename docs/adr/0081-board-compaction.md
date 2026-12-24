# 81. Compact an existing private Board on request

## Status

Proposed

## Context

An explanation built over several requests can spread across a wide area. Fitting the camera alone can make its titles too small to read on a stream. Rebuilding the graph would lose stable identities, private notes and existing review context.

## Decision

Add `compact_board` to the [learner Tools](0077-board-learning-tools.md). Use only on the Owner's explicit request. Keep coordinates out of graph operations. Accept one private Board ID, the exact base revision, a request UUID and an aspect of `16:9`, `4:3` or `9:16`. Hold the same Board and active credential locks through commit. Check the original actor, base and normalized intent for a retry before testing the head.

Order strongly connected components by dependencies. Use focus steps, sequence links and document order for stable choices. Keep repair links for distance calculations. Try at most 80 alternating-row grids near the original center. Reserve 264 by 256 units for automatic cards and 815 units of width for a standalone question. Treat [manual positions and saved sizes](0079-board-card-size.md) as fixed obstacles. Shorten branch connections by exchanging equal slots. Require an improvement in the limiting dimension for the target aspect. Use total center-to-center Manhattan distance to break ties.

The returned bounds include the collision reserves. Check Fit separately after branch swaps using the renderer’s minimum silhouettes, saved sizes, workspace padding and zoom limits. At the requested aspect, test reference screens with short sides of 720 and 1080 CSS pixels. Require at least one percentage point of estimated zoom gain on one screen and no loss on the other. Try the next grid if this test fails. Font wrapping and other viewport sizes can change the result. Dense pinned layouts can still increase route crossings or obstructions.

Stamp only changed automatic positions. Store the intent and result in the change receipt, including resolved positions and the complete extended inverse. One [revision event](0071-board-revision-events.md) updates open workspaces without changing their cameras or selections. [Selective undo](0072-selective-board-undo.md) checks later moves independently of content and size. [Claim reviews](0080-board-claim-reviews.md), versions and Lesson pins retain their original identities.

## Consequences

Apply migration 0072 before deploying. A no-op keeps a small actor-bound receipt under the same Board/request key in a separate table because the ordered change log requires a new revision. It leaves the Board, history and event stream untouched. Receipts accumulate until Board deletion. Keep this table and trigger on rollback. Older writers lock the same Board and the trigger rejects reuse of a no-op request ID, rolling back their write. Earlier images cannot replay this Tool. Follow the existing [rollback restrictions](../deploy.md#rolling-back-board-tools) for previous Board formats.
