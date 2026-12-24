# 72. Undo one committed Board revision

## Status

Proposed

[ADR 0076](0076-board-element-edits.md) extends this decision to edits, removals and their inverses.

## Context

An Owner can add a branch in one tab and move another card in a second tab. Replacing the document with a historical snapshot would lose that move. The ordered receipts in [ADR 0065](0065-private-boards.md) identify a revision within one Board. They do not contain prior positions.

## Decision

Use the same private Session endpoints and Board lock. `GET /api/boards/:id/changes` returns the current `revision` and at most 20 `items`, newest first, from one database snapshot. Each item reports the revision, actor kind and change kind. A graph summary includes counts for added nodes, edges, steps and moves, one representative ID for the editor to label, and current availability. An undo identifies its target. The Owner sees Recent changes in the Board outline. The endpoint omits operation payloads, inverse data, credentials and document content.

Send a single operation to `POST /api/boards/:id/changes`, for example

```json
{
  "requestId": "c0a60195-21c4-4a34-ab3c-7c604b000350",
  "baseRevision": 8,
  "ops": [{ "op": "undo", "targetRevision": 7 }]
}
```

Look up the normalized receipt before checking conflicts. Require a positive target at or before the supplied base on this Board. A later unrelated change is safe. A later move of an affected card conflicts even if the coordinates match again. Reject a surviving edge or step that depends on a removed item. Validate the entire resulting graph. Reject a second undo of the same revision, except for an identical retry. Earlier graph changes without inverses, renames and undo revisions are unavailable. The 20-item limit applies only to listing.

Each new graph receipt keeps the added IDs and each moved card's previous coordinates and manual flag. The 32-operation limit bounds the inverse, with a 4 KiB database check. The authenticated Owner is the receipt's existing `user_id`. The Session handler supplies `actor = session`. Leave historical attribution unknown. No Session identifier is stored.

An undo appends an immutable receipt with a unique, Owner-scoped reference to the original revision. Retire removed IDs for the lifetime of that Board. Stamp restored positions and changes to the ordered focus list with the new revision. Commit these writes, the document and the existing [revision notification](0071-board-revision-events.md) together. The editor keeps its camera and reconciles only missing selections and steps.

## Consequences

Apply migrations 0064 and 0065 before serving undo. During a rolling update or rollback, the previous writer still locks the Board and inserts a receipt in the same transaction. It omits `actor`, so a trigger checks those inserts for retired IDs and focus appends based on an outdated revision. The previous writer already checks the last surviving step and position stamps. The trigger covers removals that are invisible in the current document. A conflict aborts the entire write before notification. Compatible writers check these conditions in the application and return a specific conflict.

Existing creation, rename and graph requests still replay without inserting another receipt. Valid writes from the previous image remain possible and have the same limits as historical receipts. There is no redo or history truncation. New writes grow the receipt log and removals grow the indexed set of retired IDs. Both follow Board deletion.
