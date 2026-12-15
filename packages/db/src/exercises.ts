import { readableLesson, readableTopic, readableTrack } from "./enrollment.ts";
import {
  blockHash,
  exerciseRunRequest,
  exerciseRunResults,
  exerciseTaskForStep,
  executableTask,
  type RunRequest,
  type RunResult,
  ExerciseAnswer,
  ExerciseAssessment,
  ExerciseSubmissionId,
  ExerciseSubmissionConflict,
  type Block,
  type ExerciseAssessmentMethod,
  type ExerciseVersionStatus,
  type VerifiedPracticeProgress,
} from "@startodel/core";
import { and, desc, eq, isNull, inArray, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema.ts";
import type { Connection, Database } from "./index.ts";
import { lockLessonTopic, raiseMastery } from "./lessons.ts";
import {
  exerciseAttemptColumns,
  lockSubmission,
  submissionKey,
  ownedId,
  type Transaction,
} from "./owned.ts";
import { readingForUser } from "./reading.ts";
import { exerciseAttempts, exerciseSolutionViews, lessons, tracks } from "./schema.ts";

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
// A v2 Step is evidence of an attempt, never of completing an entire legacy Exercise.
export function exerciseCounts(lessonRows: SQL) {
  return sql`select user_id,topic_id,
      count(*)::int as exercises, count(attempt_id)::int as attempted,
      count(*) filter (where legacy and (required or not has_required))::int as total,
      count(*) filter (where legacy and (required or not has_required) and assessment='got-it')::int as completed
    from (
      select l.user_id,l.topic_id,a.id as attempt_id,a.assessment,not (b ? 'statement') as legacy,
        b @> '{"requiredForPracticeCompletion":true}' as required,
        bool_or(b @> '{"requiredForPracticeCompletion":true}') over (partition by l.user_id,l.topic_id) as has_required
      from (${lessonRows}) l cross join lateral jsonb_array_elements(l.blocks) b
      left join lateral (
        select id,assessment from ${exerciseAttempts}
        where user_id=l.user_id and lesson_id=l.lesson_id and block_id=b->>'id'
          and (run_results is null) = (not (b ? 'statement'))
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

function withVersion<
  T extends { block: Block | null; readableLessonId: string | null; exerciseHash: string | null },
>({ block, readableLessonId, ...attempt }: T) {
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

const historyColumns = { ...attemptWithBlock, report: exerciseAttempts.report };
async function savedSubmission(connection: Connection, userId: string, submissionId: string) {
  const [saved] = await connection
    .select(historyColumns)
    .from(exerciseAttempts)
    .leftJoin(lessons, attemptLesson(userId))
    .where(
      and(eq(exerciseAttempts.userId, userId), eq(exerciseAttempts.submissionId, submissionId)),
    );
  return saved;
}

function lessonOwner(tx: Transaction, userId: string, lessonId: string) {
  return sql`(${tx.select({ owner: lessons.userId }).from(lessons).where(readableLesson(userId, lessonId))})`;
}

function attemptContext(
  tx: Transaction,
  userId: string,
  lessonId: string,
  trackId: string | undefined,
) {
  return {
    userId,
    lessonId,
    trackId,
    lessonOwnerId: lessonOwner(tx, userId, lessonId),
    trackOwnerId: trackId
      ? sql`(${tx
          .select({ owner: tracks.userId })
          .from(tracks)
          .where(and(eq(tracks.id, trackId), readableTrack(userId)))})`
      : null,
    createdAt: sql`clock_timestamp()`,
  };
}

// A transaction lock cannot span execution. Pin one pool session for this UUID
// and use it for all queries so concurrent retries never need a second client.
async function deliver<T>(
  db: Connection & Partial<Pick<Database, "$client">>,
  userId: string,
  submissionId: string | undefined,
  work: (connection: Connection) => Promise<T>,
) {
  if (!db.$client) throw new Error("Check requires a database pool outside a transaction");
  if (!submissionId) return work(db);
  const key = submissionKey(userId, ExerciseSubmissionId.parse(submissionId));
  const client = await db.$client.connect();
  let discard = true;
  try {
    await client.query("select pg_advisory_lock(hashtextextended($1, 0))", [key]);
    try {
      return await work(drizzle(client, { schema }));
    } finally {
      await client.query("select pg_advisory_unlock(hashtextextended($1, 0))", [key]);
      discard = false;
    }
  } finally {
    client.release(discard);
  }
}

interface CheckInput {
  files: Record<string, string>;
  submissionId?: string;
  stepId?: string;
  trackRef?: string;
}

export function exercisesForUser(db: Connection, userId: string) {
  return {
    async ownedExercise(lessonId: string, blockId: string) {
      const [lesson] = await db
        .select({ blocks: lessons.blocks })
        .from(lessons)
        .where(ownedId(lessons, userId, lessonId));
      const block = lesson?.blocks.find((b) => b.id === blockId);
      if (block?.type === "exercise" && "statement" in block) return block;
    },
    async exerciseHistory(
      lessonId: string,
      blockId: string,
      filters: { stepId?: string; attemptId?: string } = {},
    ) {
      const rows = await db
        .select(historyColumns)
        .from(exerciseAttempts)
        .innerJoin(lessons, attemptLesson(userId))
        .where(
          and(
            eq(exerciseAttempts.userId, userId),
            eq(exerciseAttempts.lessonId, lessonId),
            eq(exerciseAttempts.blockId, blockId),
            filters.stepId === undefined ? undefined : eq(exerciseAttempts.stepId, filters.stepId),
            filters.attemptId === undefined
              ? undefined
              : eq(exerciseAttempts.id, filters.attemptId),
          ),
        )
        .orderBy(...newest);
      return rows.map(withVersion);
    },
    recordSolutionView(
      lessonId: string,
      blockId: string,
      stepId: string | undefined,
      exerciseHash: string,
    ) {
      return db.transaction(async (tx) => {
        // Serialize a reveal and a save on the same learner Topic anchor.
        if (!(await lockLessonTopic(tx, userId, lessonId))) return;
        const [lesson] = await tx
          .select({ blocks: lessons.blocks })
          .from(lessons)
          .where(readableLesson(userId, lessonId));
        const block = lesson?.blocks.find((b) => b.id === blockId);
        if (
          block?.type !== "exercise" ||
          !("statement" in block) ||
          blockHash(block) !== exerciseHash ||
          !exerciseTaskForStep(block, stepId)
        )
          return;
        await tx
          .insert(exerciseSolutionViews)
          .values({
            userId,
            lessonId,
            lessonOwnerId: lessonOwner(tx, userId, lessonId),
            blockId,
            stepId,
            exerciseHash,
          })
          .onConflictDoNothing();
        return true;
      });
    },
    checkExercise(
      lessonId: string,
      blockId: string,
      { stepId, files, submissionId, trackRef }: CheckInput,
      execute: (request: RunRequest) => Promise<RunResult>,
    ) {
      return deliver(db, userId, submissionId, async (connection) => {
        if (submissionId) {
          const saved = await savedSubmission(connection, userId, submissionId);
          if (saved) {
            if (
              saved.lessonId !== lessonId.toLowerCase() ||
              saved.blockId !== blockId ||
              saved.stepId !== (stepId ?? null) ||
              !saved.report
            )
              throw new ExerciseSubmissionConflict();
            return saved.readableLessonId ? withVersion(saved) : undefined;
          }
        }
        const [lesson] = await connection
          .select({ blocks: lessons.blocks, topicId: lessons.topicId })
          .from(lessons)
          .where(readableLesson(userId, lessonId));
        const block = lesson?.blocks.find((b) => b.id === blockId);
        if (!lesson || !block) return;
        if (block.type !== "exercise" || !("statement" in block))
          throw new RangeError("Check requires an Exercise v2 Block.");
        const task = exerciseTaskForStep(block, stepId);
        if (!task) throw new RangeError("Choose a valid Exercise Step.");
        if (!executableTask(task)) throw new RangeError("This Step has no executable Checks.");
        const request = exerciseRunRequest(task.files, files);
        if (!request)
          throw new RangeError("Submit exactly the starter files within the source limits.");
        const track = await readingForUser(connection, userId).trackForTopic(
          lesson.topicId,
          trackRef,
        );
        if (trackRef && track?.slug !== trackRef && track?.id !== trackRef.toLowerCase()) return;
        const exerciseHash = blockHash(block);
        const answer = JSON.stringify(files);
        const report = exerciseRunResults(await execute(request), task);
        const { status } = report.runResults;
        return connection.transaction(async (tx) => {
          const topic = await lockLessonTopic(tx, userId, lessonId);
          if (!topic || topic.topicId !== lesson.topicId) return;
          if (
            track &&
            (await readingForUser(tx, userId).trackForTopic(topic.topicId, track.id))?.id !==
              track.id
          )
            return;
          const [view] = await tx
            .delete(exerciseSolutionViews)
            .where(
              and(
                eq(exerciseSolutionViews.userId, userId),
                eq(exerciseSolutionViews.lessonId, lessonId),
                eq(exerciseSolutionViews.blockId, blockId),
                eq(exerciseSolutionViews.exerciseHash, exerciseHash),
                stepId === undefined
                  ? isNull(exerciseSolutionViews.stepId)
                  : eq(exerciseSolutionViews.stepId, stepId),
              ),
            )
            .returning({ id: exerciseSolutionViews.id });
          const [attempt] = await tx
            .insert(exerciseAttempts)
            .values({
              ...attemptContext(tx, userId, lessonId, track?.id),
              blockId,
              stepId,
              submissionId,
              exerciseHash,
              answer,
              report,
              solutionViewed: !!view,
              serverVerified: status !== "error",
              ...(status !== "error" && {
                assessment: status === "pass" ? ("got-it" as const) : ("not-yet" as const),
                assessmentMethod: "test_execution" as const,
                assessedAt: sql`clock_timestamp()`,
              }),
            })
            .returning({ id: exerciseAttempts.id });
          const [saved] = await tx
            .select(historyColumns)
            .from(exerciseAttempts)
            .innerJoin(lessons, attemptLesson(userId))
            .where(ownedId(exerciseAttempts, userId, attempt!.id));
          return saved && withVersion(saved);
        });
      });
    },
    async latestExerciseAttempts(lessonId: string, blockId?: string) {
      const rows = await db
        .selectDistinctOn([exerciseAttempts.blockId], attemptWithBlock)
        .from(exerciseAttempts)
        .innerJoin(lessons, attemptLesson(userId))
        .where(
          and(
            eq(exerciseAttempts.userId, userId),
            eq(exerciseAttempts.lessonId, lessonId),
            isNull(exerciseAttempts.report),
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
          const saved = await savedSubmission(tx, userId, submissionId);
          if (saved) {
            if (saved.lessonId !== lessonId.toLowerCase() || saved.blockId !== blockId)
              throw new RangeError("submissionId already used for a different Lesson or Block.");
            if (saved.report) throw new ExerciseSubmissionConflict();
            const { report: _report, ...legacy } = saved;
            return saved.readableLessonId ? withVersion(legacy) : undefined;
          }
        }
        const exercise = await exerciseTopic(tx, userId, lessonId, blockId);
        if (!exercise) return;
        const track = await readingForUser(tx, userId).trackForTopic(exercise.topicId, trackRef);
        if (trackRef && track?.slug !== trackRef && track?.id !== trackRef.toLowerCase()) return;
        const [attempt] = await tx
          .insert(exerciseAttempts)
          .values({
            ...attemptContext(tx, userId, lessonId, track?.id),
            blockId,
            submissionId,
            exerciseHash: blockHash(exercise.block),
            answer,
          })
          .returning(exerciseAttemptColumns);
        if (attempt) return { ...attempt, versionStatus: "current" as const };
      });
    },
    async assessExerciseAttempt(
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
      if (assessmentMethod === "test_execution")
        throw new RangeError("Only the server can record test_execution.");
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
              isNull(exerciseAttempts.report),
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
