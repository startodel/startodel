# 88. Keep Board measurements inside the visible claim

## Status

Proposed

## Context

A presenter needs to show a quantity, relate two outcomes or rank stages. The same claim must survive private edits, publication, a small screen and reduced motion. Rendering an arbitrary author graphic would leave the reader without a trusted value, scale or reading order.

## Decision

Extend [Board details](0082-board-details.md) with a strict type for measurements. A second discriminator chooses the fact, pair or bars. Keep at most two visual blocks in the existing detail budget. The [operation reference](../agent-guide/references/board-operations.md#measurements) defines numeric limits. Keep presentation, sorting, scale and locale formatting in the reader. Never persist drawing instructions. The design gallery and live views use the same components.

Keep the original array in the visible projection and private claim identity. Policy v2 already covers the whole claim, including a step's target and a connection's endpoints. Formatting changes leave review tokens alone. Changes to raw data require reassessment. Only the attached Lesson block's title and caption enter translation. A published snapshot keeps its authored text, raw values and original digest.

Add an optional MCP dry run to the existing graph transaction. Validate under the same locks, then return content sizes and the release blocker before reserving IDs or writing a revision. Real pagination still needs the rendered paper. A graphic that cannot fit by itself uses the same reading text for continuation and resize offsets.

## Consequences

Old strict readers reject unknown detail types. Follow the [reader-first release](../deploy.md#rolling-out-board-measurements). Existing paragraph, list and code blocks need no migration. Keep the writer gate independent of their release and enforce it after receipt replay for changes, removal, undo and publication.
