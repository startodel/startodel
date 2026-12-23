# 65. Keep Board changes private and atomic

## Status

Proposed

## Context

An Owner can arrange a question, research findings or a process as a graph. A Board can stand alone without a Track or repository. One tab may add a branch while another moves a node. Saving a whole canvas would let an older tab erase that work. Notes and source locations may contain private information even when a related Track is public.

## Decision

Use the existing Session and Owner boundary in [ADR 0004](0004-authentication-and-per-user-isolation.md). A Board has no visibility setting or public projection. Exclude Board access from the account data bound to MCP Tokens and Connections. Any future agent access requires an explicit grant for the individual Board.

Store one versioned JSONB document in PostgreSQL. Both a flow view and a line view can use the same nodes, edges and focus steps. Steps refer to stable node or edge IDs. Keep selection, active step, pan and zoom local. Treat all labels, notes and source references as untrusted text. No request fetches a source.

### Session contract

Use same-origin JSON writes up to 64 KiB. See the [strict schemas](../../packages/core/src/board.ts) and [HTTP example](../../apps/web/test/boards-http.ts).

| Request                                                              | Result                                                                                                                                                                     |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/boards` with `{name, requestId}`                          | `{id, name, revision: 0}`. The document starts at `{v: 1, nodes: [], edges: [], focusSteps: []}`.                                                                          |
| `GET /api/boards` or `GET /api/boards/before/:cursor`                | `{items, nextCursor}`. Up to 20 summaries in descending UUIDv7 order, each with `id, name, revision, updatedAt`. Use the last ID as a cursor when `nextCursor` is present. |
| `GET /api/boards/:id`                                                | `{id, name, revision, document}` at the current revision.                                                                                                                  |
| `POST /api/boards/:id/changes` with `{requestId, baseRevision, ops}` | `{revision}` of the committed batch. Each batch holds 1–32 operations in order.                                                                                            |

The cabinet lists summaries without graph content. Names may repeat. Open a Board by ID. The cursor is a path segment because Session requests reject query parameters.

All operations carry an `id`. New IDs are unique across the Board. A node or edge needs `content` with `label`, `explanation` and `evidence`. The optional `presenterNote` is a private cue. A future public snapshot must use a separate allowlist of reviewed labels, explanations and graph fields. Omit presenter notes and private source details by construction. No draft field is public by default.

An `instruction` or `observation` carries one `source`. A `git` source pins a repository, commit, relative path and line. A `web` source gives an HTTP(S) `url` without credentials, the ISO calendar `date` the author consulted it and an optional `locator` such as a table number. An `editorial` explanation carries no source. The server checks format only. The author checks the claim.

| Operation      | Additional fields         | Effect                                                                                                   |
| -------------- | ------------------------- | -------------------------------------------------------------------------------------------------------- |
| `addNode`      | `kind, content, x, y`     | Place a `question`, `step`, `decision`, `source`, `finding`, `outcome` or `note` at integer coordinates. |
| `addEdge`      | `content, from, to, kind` | Link distinct nodes. Kinds are `sequence`, `conditional`, `parallel` and `repair`.                       |
| `moveNode`     | `x, y`                    | Move an existing node and mark its position manual.                                                      |
| `addFocusStep` | `label, targetId`         | Append a step pointing to a node or edge.                                                                |

Lock the Owner's Board row, check for a previous request and apply the batch to a copy of the current document. A reference must exist at the base revision or arise earlier in the same batch. A move requires the last position change to be at or before the base. A concurrent addition to the ordered step list requires a refresh before appending. A branch can still refer to a node moved since the base. Check the final graph against 80 nodes, 160 edges, 32 steps and 128 KiB of normalized UTF-8 JSON. Commit one revision and its operation record together. Use the composite Owner key from [ADR 0011](0011-composite-ownership.md).

A UUID `requestId` identifies a creation per Owner or a batch per Board. Retrying identical normalized input returns the original receipt even after subsequent edits. Reusing the UUID with changed input fails. Missing and foreign Boards both return 404. Invalid input returns 400. Conflicts return 409 with `code`, `currentRevision` and an optional `field`. Read the current document and issue a fresh request after resolving the conflict.

## Consequences

A bounded document keeps one edit transaction small and serializes writers per Board. The operation log grows with successful writes. Keep it for the lifetime of the Board so retries remain deterministic. Deleting the Owner cascades to the Board and its log. History navigation, undo, collaboration, public review and Lesson references need separate decisions before exposing them.
