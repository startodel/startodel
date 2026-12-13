import { readableLesson, readableTopic, readableTrack } from "./enrollment.ts";
import {
  blockHash,
  ExerciseAnswer,
  ExerciseAssessment,
  ExerciseSubmissionId,
  type Block,
  type ExerciseAssessmentMethod,
  type ExerciseVersionStatus,
} from "@startodel/core";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { lockLessonTopic, raiseMastery } from "./lessons.ts";
import { exerciseAttemptColumns, lockSubmission, ownedId, type Transaction } from "./owned.ts";
import { readingForUser } from "./reading.ts";
import { exerciseAttempts, lessons, tracks } from "./schema.ts";

async function exerciseTopic(tx: Transaction, userId: string, lessonId: string, blockId: string) {
  const topic = await lockLessonTopic(tx, userId, lessonId);
  if (!topic) return;
  const [lesson] = await tx
    .select({ blocks: lessons.blocks })
    .from(lessons)
    .where(readableLesson(userId, lessonId))
    .for("share");
  const block = lesson?.blocks.find((b) => b.id === blockId);
  if (block?.type === "exercise") return { ...topic, block };
}

export function exerciseVersion(hash: string | null, block: Block | null): ExerciseVersionStatus {
  if (hash === null) return "unknown";
  return block?.type === "exercise" && blockHash(block) === hash ? "current" : "outdated";
}

const attemptWithBlock = {
  ...exerciseAttemptColumns,
  readableLessonId: lessons.id,
  block: sql<Block | null>`(select b from jsonb_array_elements(${lessons.blocks}) b
    where b->>'id' = ${exerciseAttempts.blockId})`,
};

function attemptLesson(userId: string) {
  return and(
    eq(lessons.id, exerciseAttempts.lessonId),
    readableTopic(userId, lessons.userId, lessons.topicId),
  );
}

function withVersion({
  block,
  readableLessonId,
  ...attempt
}: Omit<typeof exerciseAttempts.$inferSelect, "submissionId"> & {
  block: Block | null;
  readableLessonId: string | null;
}) {
  // After leaving a Track the Owner keeps the answer, but cannot compare the Lesson.
  const versionStatus: ExerciseVersionStatus = readableLessonId
    ? exerciseVersion(attempt.exerciseHash, block)
    : "unknown";
  return { ...attempt, versionStatus };
}

export async function recentExerciseAttempts(db: Connection, userId: string) {
  const rows = await db
    .select(attemptWithBlock)
    .from(exerciseAttempts)
    .leftJoin(lessons, attemptLesson(userId))
    .where(eq(exerciseAttempts.userId, userId))
    .orderBy(desc(exerciseAttempts.createdAt), desc(exerciseAttempts.id))
    .limit(5);
  return rows.map(withVersion);
}

export function exercisesForUser(db: Connection, userId: string) {
  return {
    async latestExerciseAttempts(lessonId: string, blockId?: string) {
      const rows = await db
        .selectDistinctOn([exerciseAttempts.blockId], attemptWithBlock)
        .from(exerciseAttempts)
        .innerJoin(lessons, attemptLesson(userId))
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
      return rows.map(withVersion);
    },
    async saveExerciseAttempt(
      lessonId: string,
      blockId: string,
      answer: string,
      trackRef?: string,
      submissionId?: string,
    ) {
      ExerciseAnswer.parse(answer);
      return db.transaction(async (tx) => {
        if (submissionId !== undefined) {
          ExerciseSubmissionId.parse(submissionId);
          await lockSubmission(tx, userId, submissionId);
          const [saved] = await tx
            .select(attemptWithBlock)
            .from(exerciseAttempts)
            .leftJoin(lessons, attemptLesson(userId))
            .where(
              and(
                eq(exerciseAttempts.userId, userId),
                eq(exerciseAttempts.submissionId, submissionId),
              ),
            );
          if (saved) {
            if (saved.lessonId !== lessonId.toLowerCase() || saved.blockId !== blockId)
              throw new RangeError("submissionId already used for a different Lesson or Block.");
            return saved.readableLessonId ? withVersion(saved) : undefined;
          }
        }
        const exercise = await exerciseTopic(tx, userId, lessonId, blockId);
        if (!exercise) return;
        const track = await readingForUser(tx, userId).trackForTopic(exercise.topicId, trackRef);
        if (trackRef && track?.slug !== trackRef && track?.id !== trackRef.toLowerCase()) return;
        const [attempt] = await tx
          .insert(exerciseAttempts)
          .values({
            userId,
            lessonId,
            lessonOwnerId: sql`(${tx.select({ owner: lessons.userId }).from(lessons).where(readableLesson(userId, lessonId))})`,
            trackOwnerId:
              track &&
              sql`(${tx
                .select({ owner: tracks.userId })
                .from(tracks)
                .where(and(eq(tracks.id, track.id), readableTrack(userId)))})`,
            blockId,
            submissionId,
            exerciseHash: blockHash(exercise.block),
            trackId: track?.id,
            answer,
            createdAt: sql`clock_timestamp()`,
          })
          .returning(exerciseAttemptColumns);
        if (attempt) return { ...attempt, versionStatus: "current" as const };
      });
    },
    assessExerciseAttempt(
      lessonId: string,
      blockId: string,
      attemptId: string,
      assessment: ExerciseAssessment,
      {
        feedback,
        assessmentMethod,
        evidence,
      }: {
        feedback?: string;
        assessmentMethod?: ExerciseAssessmentMethod;
        evidence?: string;
      } = {},
    ) {
      return db.transaction(async (tx) => {
        const exercise = await exerciseTopic(tx, userId, lessonId, blockId);
        if (!exercise) return;
        const now = new Date();
        const [attempt] = await tx
          .update(exerciseAttempts)
          .set({
            assessment: ExerciseAssessment.parse(assessment),
            feedback: feedback ?? null,
            assessmentMethod: assessmentMethod ?? null,
            evidence: evidence ?? null,
            assessedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              ownedId(exerciseAttempts, userId, attemptId),
              eq(exerciseAttempts.lessonId, lessonId),
              eq(exerciseAttempts.blockId, blockId),
            ),
          )
          .returning(exerciseAttemptColumns);
        if (attempt)
          return {
            attempt: {
              ...attempt,
              versionStatus: exerciseVersion(attempt.exerciseHash, exercise.block),
            },
            mastery: await raiseMastery(tx, userId, exercise.anchorId, exercise.topicId),
          };
      });
    },
  };
}
