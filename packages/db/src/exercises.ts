import { ExerciseAnswer, ExerciseAssessment } from "@startodel/core";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { lockLessonTopic, raiseMastery } from "./lessons.ts";
import { ownedId, type Transaction } from "./owned.ts";
import { readingForUser } from "./reading.ts";
import { exerciseAttempts, lessons } from "./schema.ts";

async function exerciseTopic(tx: Transaction, userId: string, lessonId: string, blockId: string) {
  const topicId = await lockLessonTopic(tx, userId, lessonId);
  if (!topicId) return;
  const [lesson] = await tx
    .select({ blocks: lessons.blocks })
    .from(lessons)
    .where(and(ownedId(lessons, userId, lessonId), eq(lessons.topicId, topicId)))
    .for("share");
  if (lesson?.blocks.some((block) => block.id === blockId && block.type === "exercise"))
    return topicId;
}

export function exercisesForUser(db: Connection, userId: string) {
  return {
    latestExerciseAttempts(lessonId: string, blockId?: string) {
      return db
        .selectDistinctOn([exerciseAttempts.blockId])
        .from(exerciseAttempts)
        .where(
          and(
            eq(exerciseAttempts.userId, userId),
            eq(exerciseAttempts.lessonId, lessonId),
            blockId !== undefined ? eq(exerciseAttempts.blockId, blockId) : undefined,
          ),
        )
        .orderBy(
          exerciseAttempts.blockId,
          desc(exerciseAttempts.createdAt),
          desc(exerciseAttempts.id),
        );
    },
    async saveExerciseAttempt(
      lessonId: string,
      blockId: string,
      answer: string,
      trackRef?: string,
    ) {
      ExerciseAnswer.parse(answer);
      return db.transaction(async (tx) => {
        const topicId = await exerciseTopic(tx, userId, lessonId, blockId);
        if (!topicId) return;
        const track = await readingForUser(tx, userId).trackForTopic(topicId, trackRef);
        if (trackRef && track?.slug !== trackRef && track?.id !== trackRef.toLowerCase()) return;
        const [attempt] = await tx
          .insert(exerciseAttempts)
          .values({
            userId,
            lessonId,
            blockId,
            trackId: track?.id,
            answer,
            createdAt: sql`clock_timestamp()`,
          })
          .returning();
        return attempt;
      });
    },
    assessExerciseAttempt(
      lessonId: string,
      blockId: string,
      attemptId: string,
      assessment: ExerciseAssessment,
    ) {
      return db.transaction(async (tx) => {
        const topicId = await exerciseTopic(tx, userId, lessonId, blockId);
        if (!topicId) return;
        const [attempt] = await tx
          .update(exerciseAttempts)
          .set({ assessment: ExerciseAssessment.parse(assessment), updatedAt: new Date() })
          .where(
            and(
              ownedId(exerciseAttempts, userId, attemptId),
              eq(exerciseAttempts.lessonId, lessonId),
              eq(exerciseAttempts.blockId, blockId),
            ),
          )
          .returning();
        if (attempt) return { attempt, mastery: await raiseMastery(tx, userId, topicId) };
      });
    },
  };
}
