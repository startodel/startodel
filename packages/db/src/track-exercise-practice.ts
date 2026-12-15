import {
  blockHash,
  publicExercise,
  exerciseTaskForStep,
  ExerciseSubmissionConflict,
  ExerciseClosed,
  type RunRequest,
  type RunResult,
  type ExerciseVersionStatus,
} from "@startodel/core";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { checkAnswer, deliver, type TrackCheckInput } from "./exercises.ts";
import { lockIdentity } from "./sign-in.ts";
import type { Transaction } from "./owned.ts";
import { readableTrack } from "./enrollment.ts";
import type { Connection } from "./index.ts";
import {
  exerciseAttempts as attempts,
  enrollments,
  trackExerciseOutcomes as outcomes,
  trackExercises as exercises,
  tracks,
} from "./schema.ts";

type LessonLink = { id: string; title: string };
function lessonLinks(userId: string, kind: "unlockedBy" | "relatedLessons") {
  const unread =
    kind === "unlockedBy"
      ? sql`and not exists (
    select 1 from lesson_progress p where p.user_id=${userId} and p.lesson_id=l.id and p.read_at is not null)`
      : sql``;
  return sql<LessonLink[]>`array_to_json(array(
    select json_build_object('id',l.id,'title',l.title)
    from track_exercise_lessons r join lessons l on l.user_id=r.user_id and l.id=r.lesson_id
    where r.exercise_id=${exercises.id} and r.user_id=${exercises.userId} and r.kind=${kind}
    ${unread} order by r.position))`;
}

function outcomeFor(userId: string) {
  return and(eq(outcomes.exerciseId, exercises.id), eq(outcomes.userId, userId));
}

export async function trackExerciseList(db: Connection, userId: string, trackId: string) {
  const rows = await db
    .select({
      id: exercises.id,
      title: sql<string>`coalesce(${exercises.body}->>'title',${exercises.body}#>>'{statement,goal}')`,
      remaining: lessonLinks(userId, "unlockedBy"),
      outcome: outcomes.outcome,
    })
    .from(exercises)
    .innerJoin(tracks, eq(tracks.id, exercises.trackId))
    .leftJoin(outcomes, outcomeFor(userId))
    .where(and(eq(tracks.id, trackId), readableTrack(userId)))
    .orderBy(exercises.position);
  return rows.map(({ outcome, ...row }) => ({
    ...row,
    locked: row.remaining.length > 0,
    outcome: outcome ?? ("not-started" as const),
  }));
}

const attemptFields = {
  id: attempts.id,
  exerciseId: attempts.exerciseId,
  stepId: attempts.stepId,
  exerciseHash: attempts.exerciseHash,
  answer: attempts.answer,
  assessment: attempts.assessment,
  feedback: attempts.feedback,
  assessmentMethod: attempts.assessmentMethod,
  serverVerified: attempts.serverVerified,
  report: attempts.report,
  reviewNote: attempts.reviewNote,
  createdAt: attempts.createdAt,
};

type Attempt = Pick<typeof attempts.$inferSelect, keyof typeof attemptFields>;
function present({ exerciseHash, answer, report, ...entry }: Attempt, hash: string) {
  const versionStatus: ExerciseVersionStatus = exerciseHash === hash ? "current" : "outdated";
  const summary = { ...entry, versionStatus };
  if (!report) return { ...summary, answer };
  const submitted: string | Record<string, string> = JSON.parse(answer);
  return {
    ...summary,
    ...report,
    ...(typeof submitted === "string" ? { answer: submitted } : { files: submitted }),
  };
}

export function trackExercisesForLearner(db: Connection, userId: string) {
  async function unlocked(connection: Connection, id: string) {
    const [row] = await connection
      .select({
        id: exercises.id,
        owner: exercises.userId,
        body: exercises.body,
        track: { id: tracks.id, slug: tracks.slug, title: tracks.title, language: tracks.language },
        relatedLessons: lessonLinks(userId, "relatedLessons"),
        remaining: lessonLinks(userId, "unlockedBy"),
        outcome: outcomes.outcome,
      })
      .from(exercises)
      .innerJoin(tracks, eq(tracks.id, exercises.trackId))
      .leftJoin(outcomes, outcomeFor(userId))
      .where(and(eq(exercises.id, id), readableTrack(userId)));
    if (!row || row.remaining.length) return;
    return { ...row, body: { ...row.body, id: row.id }, hash: blockHash(row.body) };
  }

  type Exercise = NonNullable<Awaited<ReturnType<typeof unlocked>>>;
  const ownAttempts = (id: string) => and(eq(attempts.userId, userId), eq(attempts.exerciseId, id));
  const open = (exercise: Exercise) => {
    if (exercise.outcome) throw new ExerciseClosed();
  };

  // Run outside the transaction. Serialize just the decision, then recheck access,
  // the current body and the outcome after any concurrent edit, reveal or Check.
  async function lock(tx: Transaction, id: string) {
    await lockIdentity(tx, "exercise:" + userId + ":" + id.toLowerCase());
    const [parent] = await tx
      .select({ id: tracks.id, owner: tracks.userId })
      .from(tracks)
      .innerJoin(exercises, eq(exercises.trackId, tracks.id))
      .where(and(eq(exercises.id, id), readableTrack(userId)))
      .for("share", { of: tracks });
    if (!parent) return;
    if (parent.owner !== userId) {
      const [active] = await tx
        .select({ id: enrollments.id })
        .from(enrollments)
        .where(
          and(
            eq(enrollments.userId, userId),
            eq(enrollments.trackId, parent.id),
            isNull(enrollments.leftAt),
          ),
        )
        .for("share");
      if (!active) return;
    }
    return unlocked(tx, id);
  }

  function close(
    tx: Transaction,
    exercise: Exercise,
    outcome: typeof outcomes.$inferSelect.outcome,
  ) {
    return tx
      .insert(outcomes)
      .values({ userId, exerciseOwnerId: exercise.owner, exerciseId: exercise.id, outcome });
  }

  async function finish(tx: Transaction, exercise: Exercise) {
    const passes = await tx
      .select({ stepId: attempts.stepId })
      .from(attempts)
      .where(
        and(
          ownAttempts(exercise.id),
          eq(attempts.exerciseHash, exercise.hash),
          eq(attempts.assessment, "got-it"),
        ),
      );
    const ids = new Set(passes.map((row) => row.stepId));
    if (
      "steps" in exercise.body
        ? exercise.body.steps.every((step) => ids.has(step.id))
        : ids.has(null)
    )
      await close(tx, exercise, "solved");
  }

  return {
    readTrackExercise(id: string) {
      return db.transaction(
        async (tx) => {
          const exercise = await unlocked(tx, id);
          if (!exercise) return;
          const { body, hash, track, relatedLessons, outcome } = exercise;
          const saved = await tx
            .selectDistinctOn([attempts.stepId], attemptFields)
            .from(attempts)
            .where(and(ownAttempts(id), eq(attempts.exerciseHash, hash)))
            .orderBy(
              attempts.stepId,
              sql`(${attempts.assessment} is not distinct from 'got-it') desc`,
              desc(attempts.createdAt),
              desc(attempts.id),
            );
          const steps = ("steps" in body ? body.steps : [body]).map((task) => {
            const stepId = "steps" in body ? task.id : null;
            const previous = saved.find((row) => row.stepId === stepId);
            const latest = previous && present(previous, hash);
            return {
              stepId,
              solved: previous?.assessment === "got-it",
              hintTiers: task.hints.map((h) => h.tier),
              latest: latest && "hiddenChecks" in latest ? { ...latest, hiddenChecks: [] } : latest,
            };
          });
          return {
            body: publicExercise(body),
            hash,
            track,
            relatedLessons,
            steps,
            outcome: outcome ?? ("not-started" as const),
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },

    async trackExerciseHistory(id: string, stepId?: string) {
      const exercise = await unlocked(db, id);
      if (!exercise) return;
      const rows = await db
        .select(attemptFields)
        .from(attempts)
        .where(and(ownAttempts(id), stepId === undefined ? undefined : eq(attempts.stepId, stepId)))
        .orderBy(desc(attempts.createdAt), desc(attempts.id));
      return rows.map((row) => present(row, exercise.hash));
    },

    async trackExerciseHint(id: string, stepId?: string, tier?: string) {
      const exercise = await unlocked(db, id);
      if (!exercise) return;
      const task = exerciseTaskForStep(exercise.body, stepId);
      const hint = task?.hints.find((h) => tier === undefined || tier === h.tier);
      return hint && { hint };
    },

    async trackExerciseRubric(id: string, stepId?: string) {
      const exercise = await unlocked(db, id);
      if (!exercise) return;
      const rubric = exerciseTaskForStep(exercise.body, stepId)?.rubric;
      return rubric && { rubric };
    },

    revealTrackExerciseSolution(id: string, stepId?: string) {
      return db.transaction(async (tx) => {
        const exercise = await lock(tx, id);
        if (!exercise) return;
        const task = exerciseTaskForStep(exercise.body, stepId);
        if (!task) return;
        if (!exercise.outcome) await close(tx, exercise, "solved-with-help");
        return {
          outcome: exercise.outcome ?? ("solved-with-help" as const),
          solution: {
            files: task.files.filter((file) => file.role === "solution"),
            explanation: task.explanation,
          },
        };
      });
    },

    checkTrackExercise(
      id: string,
      input: TrackCheckInput,
      execute: (request: RunRequest) => Promise<RunResult>,
    ) {
      const { stepId, submissionId } = input;
      return deliver(db, userId, submissionId, async (connection) => {
        const exercise = await unlocked(connection, id);
        if (!exercise) return;
        if (submissionId) {
          const [saved] = await connection
            .select(attemptFields)
            .from(attempts)
            .where(and(eq(attempts.userId, userId), eq(attempts.submissionId, submissionId)));
          if (saved) {
            if (
              saved.exerciseId !== exercise.id ||
              saved.stepId !== (stepId ?? null) ||
              (saved.report === null) !== "answer" in input
            )
              throw new ExerciseSubmissionConflict();
            return present(saved, exercise.hash);
          }
        }
        open(exercise);
        const task = exerciseTaskForStep(exercise.body, stepId);
        if (!task) throw new RangeError("Choose a valid Exercise Step.");
        const checked = await checkAnswer(input, task, exercise.body, execute);
        return connection.transaction(async (tx) => {
          const current = await lock(tx, id);
          if (!current) return;
          open(current);
          if (current.hash !== exercise.hash)
            throw new RangeError("The Exercise changed. Reload before checking again.");
          const [saved] = await tx
            .insert(attempts)
            .values({
              userId,
              trackOwnerId: current.owner,
              trackId: current.track.id,
              exerciseId: id,
              exerciseHash: current.hash,
              submissionId,
              stepId,
              ...checked,
              assessedAt: checked.assessment ? new Date() : null,
              createdAt: sql`clock_timestamp()`,
            })
            .returning(attemptFields);
          if (checked.assessment === "got-it") await finish(tx, current);
          return present(saved!, current.hash);
        });
      });
    },

    assessTrackExercise(
      id: string,
      attemptId: string,
      assessment: "got-it" | "not-yet",
      details: {
        assessmentMethod?: "self" | "agent_review";
        feedback?: string;
        evidence?: string;
      } = {},
    ) {
      return db.transaction(async (tx) => {
        const exercise = await lock(tx, id);
        if (!exercise) return;
        open(exercise);
        const [saved] = await tx
          .update(attempts)
          .set({
            assessment,
            assessmentMethod: details.assessmentMethod ?? "agent_review",
            feedback: details.feedback ?? null,
            evidence: details.evidence ?? null,
            assessedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(
            and(
              ownAttempts(id),
              eq(attempts.id, attemptId),
              eq(attempts.exerciseHash, exercise.hash),
              isNull(attempts.report),
              sql`${attempts.assessment} is distinct from 'got-it'`,
            ),
          )
          .returning(attemptFields);
        if (!saved) return;
        if (assessment === "got-it") await finish(tx, exercise);
        return { attempt: present(saved, exercise.hash) };
      });
    },
  };
}
