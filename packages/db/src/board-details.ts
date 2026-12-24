import { env } from "node:process";
import { BoardConflict, canonicalHash, type BoardBatch, type BoardDocument } from "@startodel/core";

// Phase one ships readers only. Change this in a separate release after all
// readers of this database (including the rollback image) understand details.
const released = false;

export function boardDetailsWritable() {
  // Exercise both release phases on isolated fixtures, never via a request.
  if (env.NODE_ENV === "test" && env.TEST_BOARD_DETAILS_WRITES !== undefined)
    return env.TEST_BOARD_DETAILS_WRITES === "1";
  return released;
}

function detailsById(document: BoardDocument) {
  const blocks: Record<string, unknown> = {};
  for (const { id, content } of [...document.nodes, ...document.edges]) {
    if (content.details) blocks[id] = content.details;
  }
  return blocks;
}

// Check under the Board lock after exact receipt replay. An undo or removal
// can change details even when the incoming operation carries no content.
export function guardBoardDetails(
  revision: number,
  next: BoardDocument,
  edit?: { previous: BoardDocument; ops: BoardBatch["ops"] },
) {
  if (boardDetailsWritable()) return;
  const after = detailsById(next);
  if (
    edit
      ? edit.ops.some((op) => "content" in op && op.content?.details !== undefined) ||
        canonicalHash(detailsById(edit.previous)) !== canonicalHash(after)
      : Object.keys(after).length > 0
  )
    throw new BoardConflict("DETAILS_DISABLED", revision, "content.details");
}
