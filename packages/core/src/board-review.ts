import { z } from "zod";
import { BoardCreate, BoardDocument, boardVisibleContent } from "./board.ts";
import { canonicalHash } from "./content-audit.ts";

// Bump when either the reviewer instructions or the meaning of a subject changes.
export const BOARD_REVIEW_POLICY = "board-claims/v2";

const finding = z.strictObject({
  id: BoardDocument.shape.nodes.element.shape.id,
  token: z.string().regex(/^[0-9a-f]{64}$/),
  assessment: z.enum(["acceptable", "revise", "uncertain"]),
  reason: z
    .string()
    .trim()
    .min(1)
    .max(400)
    .refine((s) => !s.includes("\0") && s.isWellFormed()),
});

export const BoardReviewBatch = z
  .strictObject({
    requestId: BoardCreate.shape.requestId,
    findings: z.array(finding).min(1).max(32),
  })
  .refine(({ findings }) => new Set(findings.map(({ id }) => id)).size === findings.length)
  .refine((batch) => new TextEncoder().encode(JSON.stringify(batch)).length <= 32 * 1024);
export type BoardReviewBatch = z.infer<typeof BoardReviewBatch>;

type Node = BoardDocument["nodes"][number];
type Edge = BoardDocument["edges"][number];

function claim({ id, kind, content }: Node | Edge) {
  return { id, kind, ...boardVisibleContent(content), evidence: content.evidence };
}

// Private storage projection. Never spread a draft element or its content here.
// The complete citation is relevant even when only its kind is visible to an Agent.
export function boardReviewSubjects(document: BoardDocument) {
  const nodes = document.nodes.map((node) => ({ type: "node" as const, ...claim(node) }));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges = document.edges.map((edge) => ({
    type: "edge" as const,
    ...claim(edge),
    from: byId.get(edge.from)!,
    to: byId.get(edge.to)!,
  }));
  const targets = new Map([...nodes, ...edges].map((target) => [target.id, target]));
  const order = document.focusSteps.map(({ id, label, targetId }) => ({ id, label, targetId }));
  const steps = order.map(({ id, targetId }) => ({
    type: "focusStep" as const,
    id,
    order,
    target: targets.get(targetId)!,
  }));
  return [...nodes, ...edges, ...steps];
}
export type BoardReviewSubject = ReturnType<typeof boardReviewSubjects>[number];

export function boardReviewIdentity(subject: BoardReviewSubject, policy = BOARD_REVIEW_POLICY) {
  return canonicalHash({ policy, subject });
}
