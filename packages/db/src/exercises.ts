import {
  enrolledTrack,
  lessonOwner,
  readableLesson,
  readableTopic,
  readableTrack,
} from "./enrollment.ts";
import {
  blockHash,
  exerciseRunRequest,
  exerciseRunResults,
  exerciseTaskForStep,
  executableTask,
  programEntry,
  programRunRequest,
  predictionReport,
  type ExerciseV2,
  type ExerciseV2Input,
  type ExerciseTask,
  type RunRequest,
  type RunResult,
  ExerciseAnswer,
  ExerciseReviewNote,
  ExerciseAssessment,
  ExerciseSubmissionId,
  ExerciseSubmissionConflict,
  type Block,
  type ExerciseAssessmentMethod,
  type ExerciseVersionStatus,
} from "@startodel/core";
import { and, desc, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema.ts";
import type { Connection, Database } from "./index.ts";
import { scheduleStep } from "./practice-queue.ts";
import { masteryForUser } from "./mastery.ts";
import { lockLessonTopic } from "./lessons.ts";
import {
  exerciseAttemptColumns,
  lockSubmission,
  submissionKey,
  ownedId,
  type Transaction,
} from "./owned.ts";
import { readingForUser } from "./reading.ts";
import {
  exerciseAttempts,
  exerciseSolutionViews,
  lessons,
  trackExercises,
  tracks,
} from "./schema.ts";

const newest = [desc(exerciseAttempts.createdAt), desc(exerciseAttempts.id)];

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

export function exerciseVersion(
  hash: string | null,
  block: Block | ExerciseV2Input | null,
): ExerciseVersionStatus {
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
    .select({ ...attemptWithBlock, body: trackExercises.body })
    .from(exerciseAttempts)
    .leftJoin(lessons, attemptLesson(userId))
    .leftJoin(
      trackExercises,
      and(
        eq(trackExercises.id, exerciseAttempts.exerciseId),
        or(eq(trackExercises.userId, userId), enrolledTrack(userId, trackExercises.trackId)),
      ),
    )
    .where(eq(exerciseAttempts.userId, userId))
    .orderBy(...newest)
    .limit(5);
  return rows.map(({ body, ...row }) => {
    if (!row.exerciseId) return withVersion(row);
    const { trackOwnerId: _owner, ...attempt } = withVersion(row);
    if (body) attempt.versionStatus = exerciseVersion(row.exerciseHash, body);
    return attempt;
  });
}

const historyColumns = {
  ...attemptWithBlock,
  report: exerciseAttempts.report,
  reviewNote: exerciseAttempts.reviewNote,
};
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
export async function deliver<T>(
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

type Submission = {
  submissionId?: string;
  stepId?: string;
};
type ExecutableAnswer = { files: Record<string, string> } | { prediction: string };
type CheckInput = Submission & { trackRef?: string } & (
    | ExecutableAnswer
    | { answer: string; assessment: "got-it" | "not-yet" }
  );
export type TrackCheckInput = Submission &
  (ExecutableAnswer | { answer: string; assessment?: "got-it" | "not-yet" });

export async function checkAnswer(
  input: TrackCheckInput,
  task: ExerciseTask,
  block: ExerciseV2,
  execute: (request: RunRequest) => Promise<RunResult>,
) {
  const { answer, report, assessment: self } = await runAnswer(input, task, block, execute);
  const status = report?.runResults.status;
  const assessment = self ?? (status === "pass" ? "got-it" : status === "fail" ? "not-yet" : null);
  return {
    answer,
    report,
    assessment,
    serverVerified: !!report && !!assessment,
    assessmentMethod: self ? "self" : assessment ? "test_execution" : null,
  } as const;
}

async function runAnswer(
  input: TrackCheckInput,
  task: ExerciseTask,
  block: ExerciseV2,
  execute: (request: RunRequest) => Promise<RunResult>,
) {
  if ("answer" in input) {
    if (task.kind !== "explain") throw new RangeError("Only explanations accept self-assessment.");
    return {
      answer: ExerciseAnswer.parse(input.answer),
      report: null,
      assessment: input.assessment,
    };
  }
  if ("prediction" in input) {
    const programs = task.files.filter((f) => f.role === "test" || f.role === "readonly");
    const file = programs[0];
    const entry = file && programEntry(file.path);
    if (task.kind !== "predict" || programs.length !== 1 || !file || !entry)
      throw new RangeError("A prediction requires one visible Node or Python program.");
    const result = await execute(
      programRunRequest(
        entry.runtime,
        [{ path: file.path, content: file.content, role: "entry" }],
        "",
      ),
    );
    return {
      answer: JSON.stringify(input.prediction),
      report: predictionReport(block.statement.goal, input.prediction, result),
    };
  }
  if (!executableTask(task)) throw new RangeError("This Step has no executable Checks.");
  const request = exerciseRunRequest(task.files, input.files, block.runtime);
  if (!request) throw new RangeError("Submit exactly the starter files within the source limits.");
  return {
    answer: JSON.stringify(input.files),
    report: exerciseRunResults(await execute(request), task),
  };
}

export function exercisesForUser(db: Connection, userId: string) {
  // The Topic lock serializes reveals with both Check and pending explanations.
  async function consumeSolutionView(
    tx: Transaction,
    lessonId: string,
    blockId: string,
    stepId: string | undefined,
    exerciseHash: string,
  ) {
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
    return !!view;
  }

  async function history(filter: SQL, ...more: (SQL | undefined)[]) {
    const rows = await db
      .select(historyColumns)
      .from(exerciseAttempts)
      .innerJoin(lessons, attemptLesson(userId))
      .where(and(eq(exerciseAttempts.userId, userId), filter, ...more))
      .orderBy(...newest);
    return rows.map(withVersion);
  }

  return {
    async ownedExercise(lessonId: string, blockId: string) {
      const [lesson] = await db
        .select({ blocks: lessons.blocks })
        .from(lessons)
        .where(ownedId(lessons, userId, lessonId));
      const block = lesson?.blocks.find((b) => b.id === blockId);
      if (block?.type === "exercise") return block;
    },
    exerciseHistory(
      lessonId: string,
      blockId: string,
      filters: { stepId?: string; attemptId?: string } = {},
    ) {
      return history(
        eq(exerciseAttempts.lessonId, lessonId),
        eq(exerciseAttempts.blockId, blockId),
        filters.stepId === undefined ? undefined : eq(exerciseAttempts.stepId, filters.stepId),
        filters.attemptId === undefined ? undefined : eq(exerciseAttempts.id, filters.attemptId),
      );
    },
    async getExerciseAttempt(attemptId: string) {
      const [attempt] = await history(eq(exerciseAttempts.id, attemptId));
      return attempt;
    },
    saveExerciseReviewNote(
      lessonId: string,
      blockId: string,
      attemptId: string,
      note: string | null,
    ) {
      const reviewNote = ExerciseReviewNote.parse(note)?.trim() || null;
      return db.transaction(async (tx) => {
        const target = and(
          ownedId(exerciseAttempts, userId, attemptId),
          eq(exerciseAttempts.lessonId, lessonId),
          eq(exerciseAttempts.blockId, blockId),
        );
        // Check ownership before locking the Lesson can create a learner Topic.
        const [attempt] = await tx
          .select({ id: exerciseAttempts.id })
          .from(exerciseAttempts)
          .where(target);
        if (!attempt || !(await lockLessonTopic(tx, userId, lessonId))) return;
        const [saved] = await tx
          .update(exerciseAttempts)
          .set({ reviewNote })
          .where(target)
          .returning({ attemptId: exerciseAttempts.id, reviewNote: exerciseAttempts.reviewNote });
        return saved;
      });
    },
    deferExercise(lessonId: string, blockId: string, stepId?: string) {
      return db.transaction(async (tx) => {
        const exercise = await exerciseTopic(tx, userId, lessonId, blockId);
        if (!exercise) return;
        const { block } = exercise;
        if ("statement" in block ? !exerciseTaskForStep(block, stepId) : stepId !== undefined)
          return;
        await scheduleStep(
          tx,
          userId,
          { lessonId, blockId, stepId, exerciseHash: blockHash(block) },
          "defer",
          new Date(),
        );
        return true;
      });
    },
    recordSolutionView(
      lessonId: string,
      blockId: string,
      stepId: string | undefined,
      exerciseHash: string,
    ) {
      return db.transaction(async (tx) => {
        const exercise = await exerciseTopic(tx, userId, lessonId, blockId);
        if (
          !exercise ||
          !("statement" in exercise.block) ||
          blockHash(exercise.block) !== exerciseHash ||
          !exerciseTaskForStep(exercise.block, stepId)
        )
          return;
        await scheduleStep(
          tx,
          userId,
          { lessonId, blockId, stepId, exerciseHash },
          "solution",
          new Date(),
        );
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
      input: CheckInput,
      execute: (request: RunRequest) => Promise<RunResult>,
    ) {
      const { stepId, submissionId, trackRef } = input;
      return deliver(db, userId, submissionId, async (connection) => {
        if (submissionId) {
          const saved = await savedSubmission(connection, userId, submissionId);
          if (saved) {
            // An explanation can be reassessed after delivery. Its method is mutable.
            const savedTextAnswer = saved.report === null;
            if (
              saved.lessonId !== lessonId.toLowerCase() ||
              saved.blockId !== blockId ||
              saved.stepId !== (stepId ?? null) ||
              savedTextAnswer !== "answer" in input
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
        const track = await readingForUser(connection, userId).trackForTopic(
          lesson.topicId,
          trackRef,
        );
        if (trackRef && track?.slug !== trackRef && track?.id !== trackRef.toLowerCase()) return;
        const exerciseHash = blockHash(block);
        const checked = await checkAnswer(input, task, block, execute);
        return connection.transaction(async (tx) => {
          const topic = await lockLessonTopic(tx, userId, lessonId);
          if (!topic || topic.topicId !== lesson.topicId) return;
          if (
            track &&
            (await readingForUser(tx, userId).trackForTopic(topic.topicId, track.id))?.id !==
              track.id
          )
            return;
          const solutionViewed = await consumeSolutionView(
            tx,
            lessonId,
            blockId,
            stepId,
            exerciseHash,
          );
          const now = new Date();
          const [attempt] = await tx
            .insert(exerciseAttempts)
            .values({
              ...attemptContext(tx, userId, lessonId, track?.id),
              blockId,
              stepId,
              submissionId,
              exerciseHash,
              solutionViewed,
              ...checked,
              assessedAt: checked.assessment ? now : null,
            })
            .returning({ id: exerciseAttempts.id });
          const [saved] = await tx
            .select(historyColumns)
            .from(exerciseAttempts)
            .innerJoin(lessons, attemptLesson(userId))
            .where(ownedId(exerciseAttempts, userId, attempt!.id));
          if (!saved) return;
          const result = withVersion(saved);
          if (result.assessment && result.versionStatus === "current")
            await scheduleStep(
              tx,
              userId,
              { lessonId, blockId, stepId, exerciseHash },
              { assessment: result.assessment, solutionViewed },
              now,
            );
          return result;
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
      stepId?: string,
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
            if (saved.report || saved.stepId !== (stepId ?? null))
              throw new ExerciseSubmissionConflict();
            const { report: _report, reviewNote: _reviewNote, ...attempt } = saved;
            return saved.readableLessonId ? withVersion(attempt) : undefined;
          }
        }
        const exercise = await exerciseTopic(tx, userId, lessonId, blockId);
        if (!exercise) return;
        const { block } = exercise;
        const v2 = "statement" in block;
        if (v2 ? exerciseTaskForStep(block, stepId)?.kind !== "explain" : stepId !== undefined)
          return;
        const track = await readingForUser(tx, userId).trackForTopic(exercise.topicId, trackRef);
        if (trackRef && track?.slug !== trackRef && track?.id !== trackRef.toLowerCase()) return;
        const exerciseHash = blockHash(block);
        const [attempt] = await tx
          .insert(exerciseAttempts)
          .values({
            ...attemptContext(tx, userId, lessonId, track?.id),
            blockId,
            stepId,
            submissionId,
            exerciseHash,
            solutionViewed:
              v2 && (await consumeSolutionView(tx, lessonId, blockId, stepId, exerciseHash)),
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
        const manualAttempt = and(
          ownedId(exerciseAttempts, userId, attemptId),
          isNull(exerciseAttempts.report),
          eq(exerciseAttempts.lessonId, lessonId),
          eq(exerciseAttempts.blockId, blockId),
        );
        let solutionViewed = false;
        if ("statement" in exercise.block) {
          const [saved] = await tx
            .select({
              stepId: exerciseAttempts.stepId,
              solutionViewed: exerciseAttempts.solutionViewed,
            })
            .from(exerciseAttempts)
            .where(manualAttempt);
          if (
            !saved ||
            exerciseTaskForStep(exercise.block, saved.stepId ?? undefined)?.kind !== "explain" ||
            assessment === "partly"
          )
            return;
          solutionViewed = saved.solutionViewed;
        }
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
          .where(manualAttempt)
          .returning(exerciseAttemptColumns);
        if (!attempt) return;
        const versionStatus = exerciseVersion(attempt.exerciseHash, exercise.block);
        if (attempt.exerciseHash && versionStatus === "current")
          await scheduleStep(
            tx,
            userId,
            { lessonId, blockId, stepId: attempt.stepId, exerciseHash: attempt.exerciseHash },
            { assessment, solutionViewed },
            now,
          );
        return {
          attempt: { ...attempt, versionStatus },
          mastery: (await masteryForUser(tx, userId).getMastery(exercise.topicId))?.level ?? 0,
        };
      });
    },
  };
}
