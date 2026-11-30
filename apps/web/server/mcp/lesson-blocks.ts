import {
  BlockInput,
  MAX_LESSON_BLOCK_OPS,
  MAX_LESSON_BLOCKS,
  MAX_LESSON_CODE_BLOCKS,
  MAX_LESSON_TEXT_LENGTH,
  TrackLanguage,
} from "@startodel/core";
import { z } from "zod";
import { lessonLookup, type Register, type UserData } from "./register";

const blockId = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);
const language = TrackLanguage.optional();
const dryRun = z.boolean().optional();
const failOnWarning = z.boolean().optional();
type LessonRow = NonNullable<Awaited<ReturnType<UserData["getLesson"]>>> & {
  translation?: string;
  results?: { index: number; op: string; blockId: string }[];
};
type PublishLesson = (
  row: LessonRow,
  options: {
    includeBlocks?: boolean;
    blockIds?: boolean;
    dryRun?: boolean;
    results?: boolean;
  },
) => Promise<Record<string, unknown> | undefined>;

const preview = `Pass dryRun true to apply the edit and roll it back. The preview reports charCount, blockCount, codeBlockCount and any limit warnings, and the Lesson, its revision, updatedAt and Translations stay unchanged. Pass failOnWarning true to reject a real write that would exceed ${MAX_LESSON_BLOCKS} Blocks, ${MAX_LESSON_TEXT_LENGTH} characters or ${MAX_LESSON_CODE_BLOCKS} Code Blocks.`;

export function registerLessonBlocks(
  register: Register,
  data: UserData,
  written: (row: LessonRow) => Record<string, unknown>,
  publish: PublishLesson,
) {
  function lessonIdOf(ref: { lessonId?: string; id?: string }) {
    return ref.lessonId ?? ref.id!;
  }
  function writeOptions(args: { dryRun?: boolean; failOnWarning?: boolean }) {
    return { dryRun: args.dryRun, failOnWarning: args.failOnWarning };
  }
  async function respond(row: LessonRow | undefined, dryRun?: boolean) {
    if (!row) return;
    if (dryRun) return publish(row, { dryRun: true, blockIds: true });
    return written(row);
  }
  register(
    "update_lesson_block",
    `Replace one Block in a Lesson identified by lessonId or id. Pass blockId from get_lesson and one block using the same schema as a Block in update_lesson. Block ids are immutable on update: the stored id stays blockId, so Quiz Attempts for that id still apply. Omit id on the block, or send the same blockId. A payload id that differs from blockId is rejected and the error names both ids. Other Blocks keep their order and content. Lesson Progress is unchanged. Pass language to store a Translation of the text only; code, structure and Quiz option order stay with the original. Keep identifiers and technical terms as in the original. Key the Block by its original Block id. The app never translates. A Block id that is not in the original, or a Quiz whose question or option count differs, is rejected and nothing is written. The original language, or no language, writes the original and increments its revision. Returns the full Lesson with its url and any Markdown or size warnings. ${preview} Prefer this for a small fix.`,
    lessonLookup.safeExtend({ blockId, block: BlockInput, language, dryRun, failOnWarning }),
    async (args) => {
      const row = await data.updateLessonBlock(
        lessonIdOf(args),
        args.blockId,
        args.block,
        args.language,
        writeOptions(args),
      );
      return respond(row, args.dryRun);
    },
  );
  register(
    "insert_lesson_block",
    `Insert one Block into a Lesson identified by lessonId or id. The block uses the same schema as a Block in update_lesson. Pass afterBlockId to place it immediately after that Block, or omit afterBlockId to insert it at the start. Omit the block id to assign one; a supplied id must be unique in the Lesson and is kept. Other Blocks keep their order and content. language, when set, must be the Lesson's original language. Change structure only on the original. Returns the full Lesson with its url and any Markdown or size warnings. ${preview}`,
    lessonLookup.safeExtend({
      block: BlockInput,
      afterBlockId: blockId.optional(),
      language,
      dryRun,
      failOnWarning,
    }),
    async (args) => {
      const row = await data.insertLessonBlock(
        lessonIdOf(args),
        args.block,
        args.afterBlockId,
        args.language,
        writeOptions(args),
      );
      return respond(row, args.dryRun);
    },
  );
  register(
    "delete_lesson_block",
    `Delete one Block from a Lesson identified by lessonId or id and blockId. Other Blocks keep their order and content. Lesson Progress, the read time for the whole Lesson, is unchanged. Quiz Attempts for that blockId remain stored. A deleted Quiz no longer counts toward Mastery, and Mastery is not lowered. language, when set, must be the Lesson's original language. Change structure only on the original. Returns the full Lesson with its url and any Markdown or size warnings. ${preview}`,
    lessonLookup.safeExtend({ blockId, language, dryRun, failOnWarning }),
    async (args) => {
      const row = await data.deleteLessonBlock(
        lessonIdOf(args),
        args.blockId,
        args.language,
        writeOptions(args),
      );
      return respond(row, args.dryRun);
    },
  );
  const lessonBlockOp = z.discriminatedUnion("op", [
    z.strictObject({ op: z.literal("update"), blockId, block: BlockInput }),
    z.strictObject({
      op: z.literal("insert"),
      block: BlockInput,
      afterBlockId: blockId.optional(),
    }),
    z.strictObject({ op: z.literal("delete"), blockId }),
    z.strictObject({ op: z.literal("move"), blockId, afterBlockId: blockId.optional() }),
  ]);
  register(
    "edit_lesson_blocks",
    `Apply up to ${MAX_LESSON_BLOCK_OPS} Block edits to one Lesson in order, in one transaction. Identify the Lesson by lessonId or id. Each op is update, insert, delete or move and uses the same fields as update_lesson_block, insert_lesson_block, delete_lesson_block or move_lesson_block. update passes blockId and block. Block ids are immutable on update: omit id on the block, or send the same blockId. A payload id that differs from blockId is rejected. insert passes block and an optional afterBlockId. delete passes blockId. move passes blockId and an optional afterBlockId. Omit afterBlockId to insert or move at the start. Every op is checked before anything is written. If one fails, the Lesson is unchanged and the error names the zero-based index, for example Op 1, and an id mismatch names both ids. language writes Translations of learner-facing text for update ops. Keep code, identifiers and technical terms as in the original, and keep Quiz option order. Key each translated Block by its original Block id. The app never translates. insert, delete and move reject a language other than the Lesson's original language. Change structure only on the original. Returns a summary with ordered blockIds, per-op results, its url, and the same Markdown or size warnings as update_lesson. It does not include Block content. Pass includeBlocks true for the full Blocks. Each result has the zero-based index, op and blockId. An insert reports the id that was assigned. ${preview} Prefer this when several Blocks change. Prefer the single-Block Tools for one Block.`,
    lessonLookup.safeExtend({
      ops: z.array(lessonBlockOp).min(1).max(MAX_LESSON_BLOCK_OPS),
      language,
      includeBlocks: z.boolean().optional(),
      dryRun,
      failOnWarning,
    }),
    async (args) => {
      const row = await data.editLessonBlocks(
        lessonIdOf(args),
        args.ops,
        args.language,
        writeOptions(args),
      );
      if (!row) return;
      return publish(row, {
        includeBlocks: args.includeBlocks,
        blockIds: true,
        dryRun: args.dryRun,
        results: true,
      });
    },
  );
  register(
    "move_lesson_block",
    `Move one Block within a Lesson identified by lessonId or id and blockId. Pass afterBlockId to place it immediately after that Block, or omit afterBlockId to move it to the start. Moving a Block after itself leaves the order unchanged. The Block id and content stay the same, so Quiz Attempts still apply. Other Blocks keep their relative order. Lesson Progress is unchanged. language, when set, must be the Lesson's original language. Change structure only on the original. Returns the full Lesson with its url and any Markdown or size warnings. ${preview}`,
    lessonLookup.safeExtend({
      blockId,
      afterBlockId: blockId.optional(),
      language,
      dryRun,
      failOnWarning,
    }),
    async (args) => {
      const row = await data.moveLessonBlock(
        lessonIdOf(args),
        args.blockId,
        args.afterBlockId,
        args.language,
        writeOptions(args),
      );
      return respond(row, args.dryRun);
    },
  );
}
