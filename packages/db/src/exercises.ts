import { readableLesson, readableTopic, readableTrack } from "./enrollment.ts";
import {
  blockHash,
  ExerciseAnswer,
  ExerciseAssessment,
  ExerciseSubmissionId,
  type Block,
  type ExerciseAssessmentMethod,
  type ExerciseVersionStatus,
  type VerifiedPracticeProgress,
} from "@startodel/core";
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { lockLessonTopic, raiseMastery } from "./lessons.ts";
import { exerciseAttemptColumns, lockSubmission, ownedId, type Transaction } from "./owned.ts";
import { readingForUser } from "./reading.ts";
import { exerciseAttempts, lessons, tracks } from "./schema.ts";

const newest = [desc(exerciseAttempts.createdAt), desc(exerciseAttempts.id)];

export function practiceProgress(
  rows: ({ completed: number; total: number } | undefined)[],
): VerifiedPracticeProgress {
  let completed = 0;
  let total = 0;
  for (const counts of rows) {
    if (!counts) continue;
    completed += counts.completed;
    total += counts.total;
  }
  const status = !total
    ? "none"
    : !completed
      ? "not-started"
      : completed === total
        ? "verified"
        : "partial";
  return { completed, total, status };
}

// Each Lesson row binds a learner to readable content. Only Author Analytics scopes attempts by Track.
export function exerciseCounts(lessonRows: SQL) {
  return sql`select user_id,topic_id,
      count(*)::int as exercises, count(attempt_id)::int as attempted,
      count(*) filter (where required or not has_required)::int as total,
      count(*) filter (where (required or not has_required) and assessment='got-it')::int as completed
    from (
      select l.user_id,l.topic_id,a.id as attempt_id,a.assessment,
        b @> '{"requiredForPracticeCompletion":true}' as required,
        bool_or(b @> '{"requiredForPracticeCompletion":true}') over (partition by l.user_id,l.topic_id) as has_required
      from (${lessonRows}) l cross join lateral jsonb_array_elements(l.blocks) b
      left join lateral (
        select id,assessment from ${exerciseAttempts}
        where user_id=l.user_id and lesson_id=l.lesson_id and block_id=b->>'id'
          and (l.track_id is null or track_id is null or track_id=l.track_id)
        order by ${sql.join(newest, sql`, `)} limit 1
      ) a on true
      where b->>'type'='exercise'
    ) attempts group by user_id,topic_id`;
}

export async function practiceByTopic(db: Connection, userId: string, ids?: string[]) {
  const scope = and(
    readableTopic(userId, lessons.userId, lessons.topicId),
    ids && inArray(lessons.topicId, ids),
  );
  const counts = exerciseCounts(sql`
    select ${userId}::uuid as user_id, null::uuid as track_id, topic_id, id as lesson_id, blocks
    from ${lessons} where ${scope}`);
  const { rows } = await db.execute<{ topic_id: string; completed: number; total: number }>(counts);
  const countsByTopic = new Map(rows.map((row) => [row.topic_id, row]));
  return (...topicIds: string[]) => practiceProgress(topicIds.map((id) => countsByTopic.get(id)));
}

async function exerciseTopic(tx: Transaction, userId: string, lessonId: string, blockId: string) {
  const topic = await lockLessonTopic(tx, userId, lessonId);
  if (!topic) return;
  const [lesson] = await tx
    .select({ blocks: lessons.blocks })
    .from(lessons)
    .where(readableLesson(userId, lessonId))
    .for("share");
  const block = lesson?.blocks.find((b) => b.id === blockId);
  // Legacy saves and self-assessments cannot verify v2 Steps.
  if (block?.type === "exercise" && !("statement" in block)) return { ...topic, block };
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
    .orderBy(...newest)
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
        .orderBy(exerciseAttempts.blockId, ...newest);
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
