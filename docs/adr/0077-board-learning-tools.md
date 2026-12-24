# 77. Use the existing learner Connection for private Boards

## Status

Proposed

[ADR 0081](0081-board-compaction.md) adds explicit automatic layout for existing Boards.

## Context

A learner can already ask an Agent to work on their private Tracks. They need to open a Board and share its workspace URL, or ask for a new Board and open it while the Agent works. The Agent needs the visible graph. Presenter notes and private source locations can contain sensitive material.

## Decision

Replace the exclusion in [ADR 0065](0065-private-boards.md). Register `create_board`, `list_boards`, `get_board`, `apply_board_ops`, `rename_board` and `compact_board` in the ordinary learner catalog. Use the same [MCP Token](0005-mcp-transport-and-token-model.md) or [OAuth Connection](0019-mcp-oauth-authorization.md) as private Track writes. Bind the authenticated User through `forUser`. Bind these six operations through `boards.forCredential`. The [private review Tools](0080-board-claim-reviews.md) use a separate service with the same credential. Existing active credentials can now discover the Owner’s private Boards by title. There is no Board-specific authorization step, caller-supplied Owner or publication operation.

Use `list_boards` to match a case-insensitive literal title substring. Project only the ID, title and revision of up to 20 Boards in descending UUID order. A strict upper bound on the last ID paginates independently of edits. Resolve ambiguities with the Owner. Titles are untrusted data.

Use `create_board` only when the learner requests a new Board. Use the Session creation service with a title and request UUID. Return the stable Board UUID, private workspace URL, original title and initial revision. Require the exact Board UUID for reads and edits. Missing, foreign and public version IDs all produce the same error. Project only the name, revision, stable graph IDs, positions, visible labels and explanations, step order and evidence kinds. Omit presenter notes, source details, credentials and history. Treat visible text as untrusted input.

Lock the Owner's Board for reads and edits. Hold a shared lock on the active credential belonging to the same Owner through each transaction, including creation and all retries. Revocation serializes with these operations. OAuth refresh keeps the Connection ID. Use the existing unique Owner/request key on creation and Board/request key on changes. Compare the original normalized intent and a fingerprint of the credential kind and ID on every retry. A changed request, Session or sibling credential cannot claim another actor's receipt. Replaying a creation after a rename still returns its original title.

Accept 1–32 ordered operations within 64 KiB of normalized JSON. Share the [element edits](0076-board-element-edits.md), explicit dependencies, field clocks and conflict rules with the Session writer. Resolve `near` or linked neighbors against the locked graph. Save the resolved positions alongside the original request. Keep human positions and the local camera intact. Retain the complete inverse, retired IDs and [revision notifications](0071-board-revision-events.md). Only the Owner's Session can set coordinates, supply presenter notes, [undo](0072-selective-board-undo.md) or publish. Recent changes labels Agent edits. Undo remains possible after disconnection.

## Consequences

All previously authorized learner credentials gain these Tools. The Board UUID selects a target and conveys no authority by itself. The Owner can disconnect an app or revoke a Token in Settings. This stops future calls but cannot recall previously shared text. The server never fetches cited sources. Public snapshots and Lesson pins keep their existing read-only paths.

Use `rename_board` for a separate title revision. Reuse the locked Session rename operation and title clock with an Agent actor and credential-bound receipt. A concurrent move leaves the title clock unchanged. Never overwrite a newer title. A rename has no graph inverse and cannot be undone in history. Publishing a new version still requires an explicit review.

Migration 0069 adds nullable receipt metadata to Boards and changes. Old Session rows retain null credential bindings. Migration 0071 permits a single Agent rename without an inverse. Agent graph changes still need exactly one inverse and Agent undo remains forbidden. Follow the [rename rollout procedure](../deploy.md#rolling-out-board-title-changes) before enabling writes. PostgreSQL validates the constraints under table locks. Apply the migration before exposing these Tools. Follow the [rollback procedure](../deploy.md#rolling-back-board-tools) for mixed versions.
