import { prepareLessonBlocks } from "@startodel/core";
import type { Connection, forUser } from "@startodel/db";
import { lessons } from "@startodel/db/schema";
import { ownedId } from "../src/owned.ts";

// Reproduce Lessons saved before new Exercise Blocks were disabled (ADR 0056).
export async function seedLessonBlocks(
  db: Connection,
  { id, userId }: { id: string; userId: string },
  blocks: unknown,
) {
  const [lesson] = await db
    .update(lessons)
    .set({ blocks: prepareLessonBlocks(blocks, id) })
    .where(ownedId(lessons, userId, id))
    .returning();
  if (!lesson) throw new Error("Missing Lesson fixture");
  return lesson;
}

export async function seedExerciseLesson(
  db: Connection,
  owner: ReturnType<typeof forUser>,
  { blocks, ...input }: Parameters<typeof owner.createLesson>[0],
) {
  const lesson = await owner.createLesson(input);
  if (!lesson) throw new Error("Missing Topic fixture");
  return seedLessonBlocks(db, lesson, blocks);
}
