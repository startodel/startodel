import {
  exerciseTranslations,
  exerciseVersionData,
  localizedExercise,
  visibleVersion,
  hasOrder,
} from "./exercise-translation.ts";
import {
  blockHash,
  resolveReadingLanguage,
  TranslationLanguage,
  type TrackExerciseInput,
  publicExercise,
  exerciseTaskForStep,
  ExerciseSubmissionConflict,
  ExerciseClosed,
  type RunRequest,
  type RunResult,
  type ExerciseVersionStatus,
  type ExerciseV2Input,
  type MigratedExercise,
  type ExerciseTask,
  ExerciseAnswer,
} from "@startodel/core";
import { and, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { checkAnswer, deliver, orderResult, type TrackCheckInput } from "./exercises.ts";
import { lockIdentity } from "./sign-in.ts";
import { workspaceReadingLanguage, type Transaction } from "./owned.ts";
import { readableTrack } from "./enrollment.ts";
import type { Connection } from "./index.ts";
import {
  exerciseAttempts as attempts,
  enrollments,
  trackExerciseOutcomes as outcomes,
  trackExercises as exercises,
  trackExerciseTranslations as translated,
  trackTranslations,
  lessonTranslations,
  trackExerciseSources as sources,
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

type ReadExerciseCandidate = { id: string; revision: number; trackId: string };

/** A single candidate whose only unmet prerequisite is the Lesson about to be marked. */
export async function firstReadExerciseCandidate(
  tx: Transaction,
  userId: string,
  trackId: string,
  lessonId: string,
) {
  const [candidate] = await tx
    .select({ id: exercises.id, revision: exercises.revision, trackId: exercises.trackId })
    .from(exercises)
    .innerJoin(tracks, eq(tracks.id, exercises.trackId))
    .leftJoin(outcomes, outcomeFor(userId))
    .where(
      and(
        eq(tracks.id, trackId),
        readableTrack(userId),
        isNull(outcomes.outcome),
        sql`array(select r.lesson_id from track_exercise_lessons r
          where r.user_id = ${exercises.userId} and r.exercise_id = ${exercises.id}
            and r.kind = 'unlockedBy' and not exists (
              select 1 from lesson_progress p where p.user_id = ${userId}
                and p.lesson_id = r.lesson_id and p.read_at is not null
            )) = array[${lessonId}::uuid]`,
      ),
    )
    .orderBy(exercises.position, exercises.id)
    .limit(1);
  return candidate;
}

export async function trackExerciseList(
  db: Connection,
  userId: string,
  trackId: string,
  language?: string,
  includeGoal = false,
) {
  const rows = await db
    .select({
      id: exercises.id,
      title: sql<string>`coalesce(${exercises.body}->>'title',${exercises.body}#>>'{statement,goal}')`,
      goal: includeGoal ? sql<string>`${exercises.body}#>>'{statement,goal}'` : sql<null>`null`,
      remaining: lessonLinks(userId, "unlockedBy"),
      outcome: outcomes.outcome,
      // Only load a body for a translated title whose source hash needs checking.
      overlay: language
        ? sql<{
            source: typeof exercises.$inferSelect.body;
            hash: string;
            title: string | null;
            goal: string | null;
          } | null>`(
        select jsonb_build_object('source', ${exercises.body}, 'hash', ${translated.sourceHash}, 'title',
          coalesce(${translated.exercise}->>'title', ${exercises.body}->>'title', ${translated.exercise}#>>'{statement,goal}'),
          'goal', ${translated.exercise}#>>'{statement,goal}')
        from ${translated} where ${translated.exerciseId} = ${exercises.id}
          and ${translated.userId} = ${exercises.userId} and ${translated.language} = ${language}
          and ${translated.language} = any(${tracks.availableLanguages})
      )`
        : sql<null>`null`,
    })
    .from(exercises)
    .innerJoin(tracks, eq(tracks.id, exercises.trackId))
    .leftJoin(outcomes, outcomeFor(userId))
    .where(and(eq(tracks.id, trackId), readableTrack(userId)))
    .orderBy(exercises.position);
  // The web catalog previews one learner-visible goal. Never forward a body or
  // a preview for an inaccessible or already completed exercise.
  const next = includeGoal && rows.find((row) => !row.outcome && !row.remaining.length);
  return rows.map(({ outcome, overlay, goal, ...row }) => {
    const current = overlay && overlay.hash === blockHash(overlay.source) ? overlay : undefined;
    const title = current?.title ?? row.title;
    const preview = current?.goal ?? goal;
    return {
      ...row,
      title,
      ...(next && next.id === row.id && preview && preview !== title ? { goal: preview } : {}),
      locked: row.remaining.length > 0,
      outcome: outcome ?? ("not-started" as const),
    };
  });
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
function present(
  { exerciseHash, answer, report, ...entry }: Attempt,
  { hash, id }: { hash: string; id: string },
) {
  const versionStatus: ExerciseVersionStatus =
    exerciseHash === null ? "unknown" : exerciseHash === hash ? "current" : "outdated";
  const summary = { ...entry, exerciseId: id, versionStatus };
  if (!report && entry.serverVerified && entry.feedback?.startsWith("order:"))
    return { ...summary, ...orderResult(answer, entry.feedback) };
  if (!report) return { ...summary, answer };
  const submitted: string | Record<string, string> = JSON.parse(answer);
  return {
    ...summary,
    ...report,
    ...(typeof submitted === "string" ? { answer: submitted } : { files: submitted }),
  };
}

// A past self-assessment or unverified test_execution claim cannot pass executable work.
function passedStep(body: ExerciseV2Input | MigratedExercise, migration: "legacy" | null) {
  const tasks = "steps" in body ? body.steps : [{ kind: body.kind, id: null }];
  const matches = tasks.map(({ id, kind }) =>
    and(
      id === null ? isNull(attempts.stepId) : eq(attempts.stepId, id),
      migration === "legacy" || kind === "explain"
        ? sql`${attempts.report} is null and ${attempts.assessmentMethod} is distinct from 'test_execution'`
        : kind === "answer" || kind === "order"
          ? and(
              eq(attempts.serverVerified, true),
              isNull(attempts.report),
              eq(attempts.assessmentMethod, "test_execution"),
            )
          : sql`${attempts.serverVerified} and ${attempts.report} #>> '{runResults,status}' = 'pass'`,
    ),
  );
  return sql<boolean>`(${attempts.assessment} = 'got-it' and ${or(...matches)}) is true`;
}

export function sourceAttempts(owner: string, lessonId: string, blockId: string) {
  return and(
    eq(attempts.lessonOwnerId, owner),
    eq(attempts.lessonId, lessonId),
    eq(attempts.blockId, blockId),
  )!;
}

// A migration credits each learner directly in SQL. No learner data goes to the author.
export function recordSolves(
  tx: Transaction,
  exercise: {
    owner: string;
    id: string;
    hash: string;
    body: ExerciseV2Input | MigratedExercise;
    migration: "legacy" | null;
  },
  scope: SQL,
) {
  const { owner, id, hash, body } = exercise;
  const steps = "steps" in body ? body.steps.length : 1;
  return tx.execute(sql`insert into track_exercise_outcomes (user_id, exercise_owner_id, exercise_id, outcome)
    select user_id, ${owner}, ${id}, 'solved' from exercise_attempts
    where ${scope} and exercise_hash = ${hash} and ${passedStep(body, exercise.migration)}
    group by user_id having count(distinct coalesce(step_id, '')) = ${steps}`);
}

export function trackExercisesForLearner(
  db: Connection,
  userId: string,
  orderSeed = (id: string) => userId + "/" + id,
) {
  async function unlocked(connection: Connection, id: string, uiLocale?: string) {
    const [row] = await connection
      .select({
        id: exercises.id,
        owner: exercises.userId,
        revision: exercises.revision,
        source: { lessonId: sources.lessonId, blockId: sources.blockId },
        body: exercises.body,
        availableLanguages: tracks.availableLanguages,
        readingLanguage: workspaceReadingLanguage(userId),
        localized: exerciseTranslations,
        migration: exercises.migration,
        track: { id: tracks.id, slug: tracks.slug, title: tracks.title, language: tracks.language },
        relatedLessons: lessonLinks(userId, "relatedLessons"),
        remaining: lessonLinks(userId, "unlockedBy"),
        outcome: outcomes.outcome,
      })
      .from(exercises)
      .innerJoin(tracks, eq(tracks.id, exercises.trackId))
      .leftJoin(
        sources,
        and(eq(sources.exerciseId, exercises.id), eq(sources.userId, exercises.userId)),
      )
      .leftJoin(outcomes, outcomeFor(userId))
      .where(and(eq(exercises.id, id), readableTrack(userId)));
    if (!row || row.remaining.length) return;
    const { hash, translations } = exerciseVersionData(row.body, row.localized);
    const language = resolveReadingLanguage(
      {
        language: row.track.language,
        availableLanguages: row.availableLanguages,
        readingLanguage: row.readingLanguage,
      },
      uiLocale ?? row.track.language,
    );
    const translated =
      language !== row.track.language &&
      row.migration !== "legacy" &&
      translations.find((t) => t.language === language);
    const body = translated
      ? localizedExercise(row.body as TrackExerciseInput["body"], translated.exercise)
      : row.body;
    return {
      ...row,
      body: { ...body, id: row.id },
      hash,
      readingLanguage: language,
      language: translated ? language : row.track.language,
    };
  }

  type Exercise = NonNullable<Awaited<ReturnType<typeof unlocked>>>;
  function reference(task: ExerciseTask) {
    return {
      files: task.files.filter((file) => file.role === "solution"),
      explanation: task.explanation,
    };
  }
  // The reference is unlocked only by a saved answer to this exact version.
  // This is not an explicit reveal and must not close the Exercise.
  function submissionResult(saved: Attempt, exercise: Exercise) {
    const attempt = present(saved, exercise);
    const task = exercise.body;
    if (exercise.migration !== "legacy" || "steps" in task || attempt.versionStatus !== "current")
      return attempt;
    return { ...attempt, solution: reference(task) };
  }
  const ownAttempts = (id: string) => and(eq(attempts.userId, userId), eq(attempts.exerciseId, id));
  function historyScope({ id, source, owner }: Exercise) {
    return and(
      eq(attempts.userId, userId),
      or(
        eq(attempts.exerciseId, id),
        source ? sourceAttempts(owner, source.lessonId, source.blockId) : undefined,
      ),
    )!;
  }
  const open = (exercise: Exercise) => {
    if (exercise.outcome) throw new ExerciseClosed();
  };

  // Run outside the transaction. Serialize just the decision, then recheck access,
  // the current body and the outcome after any concurrent edit, reveal or Check.
  async function lock(tx: Transaction, id: string, uiLocale?: string) {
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
    return unlocked(tx, id, uiLocale);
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

  return {
    async readCompletionExercise(candidate: ReadExerciseCandidate, uiLocale?: string) {
      // Reuse the actual Exercise access gate/localization, then reject edited,
      // closed, relocked or out-of-scope candidates. This does not read Attempts.
      const exercise = await unlocked(db, candidate.id, uiLocale);
      if (
        !exercise ||
        exercise.revision !== candidate.revision ||
        exercise.track.id !== candidate.trackId ||
        exercise.outcome
      )
        return;
      return {
        id: exercise.id,
        title: exercise.body.title ?? exercise.body.statement.goal,
      };
    },
    readTrackExercise(id: string, uiLocale?: string) {
      return db.transaction(
        async (tx) => {
          const exercise = await unlocked(tx, id, uiLocale);
          if (!exercise) return;
          const { body, hash, track, relatedLessons, outcome, readingLanguage } = exercise;
          // Use the same published language for the back link and prerequisite titles.
          const language = TranslationLanguage.safeParse(readingLanguage);
          if (language.success && language.data !== track.language) {
            const [translation] = await tx
              .select({ title: trackTranslations.title })
              .from(trackTranslations)
              .where(
                and(
                  eq(trackTranslations.userId, exercise.owner),
                  eq(trackTranslations.trackId, track.id),
                  eq(trackTranslations.language, language.data),
                ),
              );
            track.title = translation?.title ?? track.title;
            if (relatedLessons.length) {
              const titles = await tx
                .select({ id: lessonTranslations.lessonId, title: lessonTranslations.title })
                .from(lessonTranslations)
                .where(
                  and(
                    eq(lessonTranslations.userId, exercise.owner),
                    inArray(
                      lessonTranslations.lessonId,
                      relatedLessons.map((item) => item.id),
                    ),
                    eq(lessonTranslations.language, language.data),
                  ),
                );
              const byId = new Map(titles.map((item) => [item.id, item.title]));
              for (const item of relatedLessons) item.title = byId.get(item.id) ?? item.title;
            }
          }
          const passed = passedStep(body, exercise.migration);
          const saved = await tx
            .selectDistinctOn([attempts.stepId], { attempt: attemptFields, passed })
            .from(attempts)
            .where(and(historyScope(exercise), eq(attempts.exerciseHash, hash)))
            .orderBy(attempts.stepId, desc(passed), desc(attempts.createdAt), desc(attempts.id));
          const steps = ("steps" in body ? body.steps : [body]).map((task) => {
            const stepId = "steps" in body ? task.id : null;
            const previous = saved.find((row) => row.attempt.stepId === stepId);
            const latest = previous && submissionResult(previous.attempt, exercise);
            return {
              stepId,
              solved: previous?.passed ?? false,
              hintTiers: task.hints.map((h) => h.tier),
              // Keep the sanitized hidden-check rows. Titles and onFail clues
              // are already stored without hidden stdout or assertions, and
              // history shows the same report through present().
              latest,
            };
          });
          return {
            body: publicExercise(body, [], hasOrder(body) ? orderSeed(id) : undefined),
            migration: exercise.migration,
            hash: visibleVersion(exercise),
            track: { ...track, language: exercise.language },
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
        .where(
          and(
            historyScope(exercise),
            stepId === undefined ? undefined : eq(attempts.stepId, stepId),
          ),
        )
        .orderBy(desc(attempts.createdAt), desc(attempts.id));
      return rows.map((row) => present(row, exercise));
    },

    async trackExerciseHint(id: string, stepId?: string, tier?: string, uiLocale?: string) {
      const exercise = await unlocked(db, id, uiLocale);
      if (!exercise) return;
      const task = exerciseTaskForStep(exercise.body, stepId);
      const hint = task?.hints.find((h) => tier === undefined || tier === h.tier);
      return hint && { hint };
    },

    async trackExerciseRubric(id: string, stepId?: string, uiLocale?: string) {
      const exercise = await unlocked(db, id, uiLocale);
      if (!exercise) return;
      const task = exerciseTaskForStep(exercise.body, stepId);
      const rubric = task && "rubric" in task ? task.rubric : undefined;
      return rubric && { rubric };
    },

    revealTrackExerciseSolution(id: string, stepId?: string, uiLocale?: string) {
      return db.transaction(async (tx) => {
        const exercise = await lock(tx, id, uiLocale);
        if (!exercise) return;
        const task = exerciseTaskForStep(exercise.body, stepId);
        if (!task) return;
        if (!exercise.outcome) await close(tx, exercise, "solved-with-help");
        return {
          outcome: exercise.outcome ?? ("solved-with-help" as const),
          solution: reference(task),
        };
      });
    },

    checkTrackExercise(
      id: string,
      input: TrackCheckInput,
      execute: (request: RunRequest) => Promise<RunResult>,
      uiLocale?: string,
    ) {
      const { stepId, submissionId } = input;
      return deliver(db, userId, submissionId, async (connection) => {
        const exercise = await unlocked(connection, id, uiLocale);
        if (!exercise) return;
        if (exercise.migration === "legacy" && !("answer" in input))
          throw new RangeError("This Step has no executable Checks.");
        if (submissionId) {
          const [saved] = await connection
            .select(attemptFields)
            .from(attempts)
            .where(and(eq(attempts.userId, userId), eq(attempts.submissionId, submissionId)));
          if (saved) {
            if (
              saved.exerciseId !== exercise.id ||
              saved.stepId !== (stepId ?? null) ||
              (saved.report === null) !== ("answer" in input || "order" in input) ||
              (saved.report === null &&
                saved.serverVerified &&
                saved.feedback?.startsWith("order:") === true) !==
                "order" in input ||
              ("order" in input && saved.answer !== JSON.stringify(input.order))
            )
              throw new ExerciseSubmissionConflict();
            return submissionResult(saved, exercise);
          }
        }
        open(exercise);
        const task = exerciseTaskForStep(exercise.body, stepId);
        if (!task) throw new RangeError("Choose a valid Exercise Step.");
        const checked =
          exercise.migration === "legacy" && "answer" in input
            ? {
                answer: ExerciseAnswer.parse(input.answer),
                report: null,
                assessment: null,
                assessmentMethod: null,
                serverVerified: false,
              }
            : await checkAnswer(input, task, exercise.body, execute);
        return connection.transaction(async (tx) => {
          const current = await lock(tx, id, uiLocale);
          if (!current) return;
          open(current);
          if (current.hash !== exercise.hash || current.language !== exercise.language)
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
          if (checked.assessment === "got-it")
            await recordSolves(tx, current, historyScope(current));
          return submissionResult(saved!, current);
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
      if (
        !["got-it", "not-yet"].includes(assessment) ||
        !["self", "agent_review"].includes(details.assessmentMethod ?? "agent_review")
      )
        throw new RangeError("Assess an answer as got-it or not-yet by self or agent_review.");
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
              eq(attempts.serverVerified, false),
              sql`${attempts.assessment} is distinct from 'got-it'`,
            ),
          )
          .returning(attemptFields);
        if (!saved) return;
        if (assessment === "got-it") await recordSolves(tx, exercise, historyScope(exercise));
        return { attempt: present(saved, exercise) };
      });
    },
  };
}
