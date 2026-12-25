import { env } from "node:process";
import { isDeepStrictEqual } from "node:util";
import { and, eq, sql } from "drizzle-orm";
import {
  codeOutputVerificationHash,
  type Block,
  type LessonTranslationBlocks,
} from "@startodel/core";
import { lessons, lessonTranslations } from "./schema.ts";
import type { Transaction } from "./owned.ts";

// Enable in a separate release after the readers AND the panel. See docs/deploy.md.
const released = false;

export function codeExperimentsWritable() {
  if (env.NODE_ENV === "test" && env.TEST_CODE_EXPERIMENT_WRITES !== undefined)
    return env.TEST_CODE_EXPERIMENT_WRITES === "1";
  return released;
}

const disabled = "Code Block experiment writes are disabled during the reader rollout.";
const missing = (id: string) =>
  `Block ${id} already has an experiment. Reread it and retain both fields, or patch only the intended text.`;

function experiments(blocks: Block[]) {
  const result = new Map<string, Extract<Block, { type: "code" }>>();
  for (const block of blocks)
    if (block.type === "code" && block.experiment) result.set(block.id, block);
  return result;
}

// Compare by stable id under the Lesson lock. Moving a Block is harmless.
// A full replacement from a pre-experiment client is never a request to clear.
export function guardCodeExperiments(before: Block[], after: Block[], removing?: string) {
  const previous = experiments(before);
  const next = experiments(after);
  const writable = codeExperimentsWritable();
  if (!writable && previous.size !== next.size) throw new RangeError(disabled);
  for (const [id, old] of previous) {
    const block = next.get(id);
    if (old === block) continue;
    if (!writable && !isDeepStrictEqual(old.experiment, block?.experiment))
      throw new RangeError(disabled);
    if (!block) {
      if (removing !== id) throw new RangeError(missing(id));
      continue;
    }
    // Ignore surrounding prose and Code Notes. Bind the action to the actual files,
    // entry, language, runtime and Expected Output.
    if (codeOutputVerificationHash(old) !== codeOutputVerificationHash(block)) {
      if (!writable) throw new RangeError(disabled);
      if (old.experiment!.instructions === block.experiment!.instructions)
        throw new RangeError(
          `Block ${id} changed program. Revise the experiment instructions or explicitly clear the experiment before revalidating it.`,
        );
    }
  }
}

export function guardTranslatedExperiments(
  before: LessonTranslationBlocks,
  after: LessonTranslationBlocks,
  original: Block[],
) {
  const writable = codeExperimentsWritable();
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const previous = before[id];
    const next = after[id];
    if (previous === next || (!previous?.experiment && !next?.experiment)) continue;
    if (
      !writable &&
      (!isDeepStrictEqual(previous?.experiment, next?.experiment) ||
        previous?.sourceHash !== next?.sourceHash)
    )
      throw new RangeError(disabled);
    if (!next?.experiment && original.some((b) => b.id === id && b.type === "code" && b.experiment))
      throw new RangeError(missing(id));
  }
}

// Explicit Lesson and Topic deletes also cascade to Translation overlays. Lock
// the affected Lessons in stable order so a writer cannot race the check.
export async function guardExperimentDeletion(
  tx: Transaction,
  owner: string,
  target: { lessonId: string } | { topicId: string },
) {
  if (codeExperimentsWritable()) return;
  const rows = await tx
    .select({
      id: lessons.id,
      rich: sql<boolean>`jsonb_path_exists(${lessons.blocks}, '$[*].experiment')`,
    })
    .from(lessons)
    .where(
      and(
        eq(lessons.userId, owner),
        "topicId" in target ? eq(lessons.topicId, target.topicId) : eq(lessons.id, target.lessonId),
      ),
    )
    .orderBy(lessons.id)
    .for("update");
  if (!rows.length) return;
  if (rows.some((r) => r.rich)) throw new RangeError(disabled);
  const [overlay] = await tx
    .select({ id: lessonTranslations.lessonId })
    .from(lessonTranslations)
    .where(
      and(
        eq(lessonTranslations.userId, owner),
        sql`${lessonTranslations.lessonId}=any(${sql.param(rows.map((r) => r.id))}::uuid[])`,
        sql`jsonb_path_exists(${lessonTranslations.blocks}, '$.*.experiment')`,
      ),
    )
    .limit(1);
  if (overlay) throw new RangeError(disabled);
}
