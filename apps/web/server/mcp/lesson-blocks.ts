import { BlockInput } from "@startodel/core";
import { z } from "zod";
import { lessonLookup, type Register, type UserData } from "./register";

const blockId = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);
type LessonRow = NonNullable<Awaited<ReturnType<UserData["getLesson"]>>>;

export function registerLessonBlocks(
  register: Register,
  data: UserData,
  written: (row: LessonRow) => Record<string, unknown>,
) {
  function lessonIdOf(ref: { lessonId?: string; id?: string }) {
    return ref.lessonId ?? ref.id!;
  }
  register(
    "update_lesson_block",
    "Replace one Block in a Lesson identified by lessonId or id. Pass blockId from get_lesson and one block using the same schema as a Block in update_lesson. The stored id stays blockId, so Quiz Attempts for that id still apply. Omit id on the block, or send the same blockId. Other Blocks keep their order and content. Lesson Progress is unchanged. Returns the full Lesson with its url and any Markdown warnings. Prefer this for a small fix.",
    lessonLookup.safeExtend({ blockId, block: BlockInput }),
    async (args) => {
      const row = await data.updateLessonBlock(lessonIdOf(args), args.blockId, args.block);
      if (row) return written(row);
    },
  );
  register(
    "insert_lesson_block",
    "Insert one Block into a Lesson identified by lessonId or id. The block uses the same schema as a Block in update_lesson. Pass afterBlockId to place it immediately after that Block, or omit afterBlockId to insert it at the start. Omit the block id to assign one; a supplied id must be unique in the Lesson and is kept. Other Blocks keep their order and content. Returns the full Lesson with its url and any Markdown warnings.",
    lessonLookup.safeExtend({ block: BlockInput, afterBlockId: blockId.optional() }),
    async (args) => {
      const row = await data.insertLessonBlock(lessonIdOf(args), args.block, args.afterBlockId);
      if (row) return written(row);
    },
  );
  register(
    "delete_lesson_block",
    "Delete one Block from a Lesson identified by lessonId or id and blockId. Other Blocks keep their order and content. Lesson Progress, the read time for the whole Lesson, is unchanged. Quiz Attempts for that blockId remain stored. A deleted Quiz no longer counts toward Mastery, and Mastery is not lowered. Returns the full Lesson with its url and any Markdown warnings.",
    lessonLookup.safeExtend({ blockId }),
    async (args) => {
      const row = await data.deleteLessonBlock(lessonIdOf(args), args.blockId);
      if (row) return written(row);
    },
  );
  register(
    "move_lesson_block",
    "Move one Block within a Lesson identified by lessonId or id and blockId. Pass afterBlockId to place it immediately after that Block, or omit afterBlockId to move it to the start. Moving a Block after itself leaves the order unchanged. The Block id and content stay the same, so Quiz Attempts still apply. Other Blocks keep their relative order. Lesson Progress is unchanged. Returns the full Lesson with its url and any Markdown warnings.",
    lessonLookup.safeExtend({ blockId, afterBlockId: blockId.optional() }),
    async (args) => {
      const row = await data.moveLessonBlock(lessonIdOf(args), args.blockId, args.afterBlockId);
      if (row) return written(row);
    },
  );
}
