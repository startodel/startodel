import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import { z } from "zod";
import type { Block } from "./content.ts";

export function blockHash({ id: _id, ...content }: Block) {
  const json = JSON.stringify(content, (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, (value as Record<string, unknown>)[key]]),
        )
      : value,
  );
  return bytesToHex(sha256(utf8ToBytes(json)));
}

const category = z.enum(["facts", "code", "fluff", "gaps"]);
const comment = z.string().trim().min(1);
const block = z.strictObject({
  lessonId: z.guid(),
  blockId: z.string().min(1),
  hash: z.string().regex(/^[0-9a-f]{64}$/),
});
export const BlockAudit = z.discriminatedUnion("level", [
  block.extend({
    level: z.literal("green"),
    category: category.optional(),
    comment: comment.optional(),
  }),
  block.extend({ level: z.enum(["yellow", "red"]), category, comment }),
]);
export type BlockAudit = z.infer<typeof BlockAudit>;

type BlockStatus = { blockId: string; level: BlockAudit["level"] | "unchecked" };
export function inviteAuditIssues(lessons: { id: string; blocks: BlockStatus[] }[]) {
  return lessons.flatMap((lesson) =>
    lesson.blocks
      .filter((block) => block.level !== "green")
      .map(({ blockId, level }) => ({ lessonId: lesson.id, blockId, level })),
  );
}

export class InviteAuditError extends RangeError {
  readonly blocks: ReturnType<typeof inviteAuditIssues>;

  constructor(blocks: ReturnType<typeof inviteAuditIssues>) {
    super(
      blocks.length
        ? blocks.map((b) => `Lesson ${b.lessonId}, Block ${b.blockId}: ${b.level}`).join("\n")
        : "An Invite Track needs at least one Lesson.",
    );
    this.blocks = blocks;
  }
}
