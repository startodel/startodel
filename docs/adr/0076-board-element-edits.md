# 76. Edit individual Board elements

## Status

Proposed

## Context

A user editing a label can be looking at an older position. A user removing the same card might also have missed a new connection. [The Session contract](0065-private-boards.md) and [selective undo](0072-selective-board-undo.md) originally treated graph content as immutable. A previous writer can still reach the same database during an upgrade.

## Decision

Keep document v1, the Owner lock, the 64 KiB Session request limit and the 1–32 operation batch. Use the existing `POST /api/boards/:id/changes` route. In the editor, open the Board outline to edit a card, connection or focus step, connect existing cards or add a step. Each editor form sends one operation. Use the [strict graph schema](../../packages/core/src/board.ts) for multi-operation changes such as moving a connection and its step before removing a card.

```json
{
  "requestId": "779f6172-d2db-4379-8a13-3cfadcb6a022",
  "baseRevision": 4,
  "ops": [
    { "op": "editNode", "id": "result", "content": { "label": "Check the result" } },
    { "op": "editEdge", "id": "retry", "kind": "repair", "to": "result" },
    { "op": "editFocusStep", "id": "inspect", "targetId": "retry", "index": 0 },
    { "op": "removeNode", "id": "draft" }
  ]
}
```

All operations identify the element by its stable `id`. Each edit supplies at least one field. An omitted field stays unchanged.

| Operation                                     | Fields and effect                                                                                                                                                |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `editNode`                                    | Change `kind` or patch `content`.                                                                                                                                |
| `editEdge`                                    | Change `kind`, patch `content` or reconnect `from`, `to` or both. Steps targeting the edge keep following its ID.                                                |
| `editFocusStep`                               | Change `label`, `targetId` or zero-based `index`. Remove the step from the list before applying the index.                                                       |
| `addFocusStep`                                | Optionally insert at a zero-based `index` up to the current length. Omit it to append.                                                                           |
| `removeFocusStep`, `removeEdge`, `removeNode` | Remove exactly one element. Reconnect, retarget or explicitly remove dependents in the batch. A dangling reference returns `DEPENDENT` and rolls back the batch. |

A content patch accepts `label`, `explanation` and complete `evidence` values using the same evidence rules as additions. It cannot change a private `presenterNote`. The editor reads only the display fields into drafts. It leaves evidence intact.

Check each reference against the base or an earlier addition. Edit existing content at most once per element per batch. A node may also move once. Removing it consumes both operations on that node. Only the final graph must fit the existing limits. No operation can reuse a live or retired ID, including an ID removed earlier in the batch.

### Conflicts and undo

Keep the last content edit of each live, edited ID in `boards.edit_revisions`, outside the strict document. Content includes kind and endpoints. Movement uses only the existing position clock. A node removal checks both clocks. Changing any part of the ordered step list checks the list revision and surviving creation stamps. Stale changes return 409 even after an intervening change back. Keep the original base and UUID on a retry. The editor keeps a conflicting draft available to copy and requires reopening the current element before another write.

Keep simple inverses in the original 4 KiB column. Put the entire inverse of any batch with edits or removals in `board_changes.edit_inverse`. One entry per affected operation stores the previous editable values, or the complete removed item and its slot. Only removals need the private cue. The database bounds the extended inverse at 160 KiB for the 128 KiB document plus entry metadata and JSONB text spacing. History returns counts, one ID and availability. It never returns old content or the inverse.

Undo checks the same candidate as history. Preserve later changes to unrelated elements and independent positions. Refuse to erase an edited addition, overwrite a later edit or reconnect to a missing or recreated endpoint. Restoring a step's old slot requires an unchanged step list since the target revision. Validate the final document again. A deletion reserves its IDs. Only the unique undo of that deletion can consume those reservations under the lock. Restore the original IDs with fresh creation and position stamps, so requests based on the previous lifetime fail. IDs retired by undoing additions remain retired permanently. All updates, reservations, receipts and the revision notification commit together.

## Consequences

Apply migration 0068 before serving these writes. Existing documents, receipts and their hashes stay unchanged. No backfill is required. Roll back the application with the additive schema and both guard triggers left in place. Old readers can read the entire document. The previous history implementation labels a receipt with no old inverse as a rename and cannot undo it. Its attempted undo of an older addition containing an edited item fails at the receipt trigger and may return 500. The entire transaction rolls back. The current writer detects the conflict before inserting and returns 409. Finish replacing old instances before enabling editing for users.

The private receipt log grows with changed content. The new contract grants no additional access. Any integration outside the Session must independently enforce its authorization and projection rules.
