import { env } from "node:process";
import {
  BoardConflict,
  canonicalHash,
  isBoardVisual,
  type BoardBatch,
  type BoardDocument,
} from "@startodel/core";

// Deploy only after verifying compatible readers and rollback images.
// See "Rolling out Board details" in docs/deploy.md.
const released = true;
// The minimum compatible reader for visual writes and rollback is #729.
// See "Rolling out Board measurements" in docs/deploy.md.
const visualsReleased = true;

export function boardVisualsWritable() {
  if (env.NODE_ENV === "test" && env.TEST_BOARD_VISUAL_WRITES !== undefined)
    return env.TEST_BOARD_VISUAL_WRITES === "1";
  return visualsReleased;
}

export function boardDetailsWritable() {
  // Exercise both release phases on isolated fixtures, never via a request.
  if (env.NODE_ENV === "test" && env.TEST_BOARD_DETAILS_WRITES !== undefined)
    return env.TEST_BOARD_DETAILS_WRITES === "1";
  return released;
}

function detailsById(document: BoardDocument, visualsOnly: boolean) {
  const blocks: Record<string, unknown> = {};
  for (const { id, content } of [...document.nodes, ...document.edges]) {
    if (content.details && (!visualsOnly || content.details.some(isBoardVisual)))
      blocks[id] = content.details;
  }
  return blocks;
}

type Edit = { previous: BoardDocument; ops: BoardBatch["ops"] };

// Check under the Board lock after exact receipt replay. An undo or removal
// can change details even when the incoming operation carries no content.
export function boardDetailBlocker(next: BoardDocument, edit?: Edit) {
  const visualsOnly = boardDetailsWritable();
  if (visualsOnly && boardVisualsWritable()) return;
  const after = detailsById(next, visualsOnly);
  const blocked = edit
    ? edit.ops.some(
        (op) =>
          "content" in op &&
          op.content?.details !== undefined &&
          (!visualsOnly || op.content.details?.some(isBoardVisual)),
      ) || canonicalHash(detailsById(edit.previous, visualsOnly)) !== canonicalHash(after)
    : Object.keys(after).length > 0;
  if (blocked) return visualsOnly ? "VISUALS_DISABLED" : "DETAILS_DISABLED";
}

export function guardBoardDetails(revision: number, next: BoardDocument, edit?: Edit) {
  const code = boardDetailBlocker(next, edit);
  if (code) throw new BoardConflict(code, revision, "content.details");
}
