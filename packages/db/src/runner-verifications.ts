import {
  codeOutputVerificationHash,
  exerciseVerificationHash,
  programTask,
  type OutputCheck,
  type VerificationItem,
} from "@startodel/core";
import type { ExerciseProbe } from "./schema.ts";
import { and, eq, exists, gt, inArray, notExists, or, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownedId, referencedRow } from "./owned.ts";
import {
  exerciseStepCheckpoints as cp,
  lessons,
  runnerVerifications as cache,
  trackExercises,
  tracks,
  trackTopics,
} from "./schema.ts";
import { originalExerciseRevision, ownerBody } from "./exercise-translation.ts";

type Status = "passed" | "failed";
type Target =
  | {
      targetKind: "code_block_output";
      lessonId: string;
      blockId: string;
      details: { exitCode: number | null; diff?: string };
    }
  | {
      targetKind: "track_exercise";
      trackId: string;
      exerciseId: string;
      details: { findings: Record<string, unknown>[]; probes?: ExerciseProbe[] } | null;
    };

export function runnerVerificationsForOwner(db: Connection, ownerId: string) {
  const owned = eq(cache.ownerId, ownerId);
  async function blocks(lessonIds: string[]) {
    const rows = lessonIds.length
      ? await db
          .select()
          .from(cache)
          .where(
            and(
              owned,
              eq(cache.targetKind, "code_block_output"),
              inArray(cache.lessonId, [...new Set(lessonIds)]),
            ),
          )
      : [];
    return new Map(
      rows.flatMap(({ lessonId, blockId, contentHash, status, details }) =>
        lessonId &&
        blockId &&
        details &&
        "exitCode" in details &&
        Number.isInteger(details.exitCode)
          ? [[lessonId + ":" + blockId, { contentHash, status, details }] as const]
          : [],
      ),
    );
  }
  // Older rows rely on the checkpoint alone. Until their next write, keep
  // suppressing them on reads, even when the newer Step passed.
  function newerCheckpoint(connection: Connection) {
    return connection
      .select({ key: cp.stepKey })
      .from(cp)
      .where(
        and(
          eq(cp.ownerId, ownerId),
          eq(cp.exerciseId, cache.exerciseId),
          eq(cp.contentHash, cache.contentHash),
          gt(cp.updatedAt, cache.verifiedAt),
        ),
      );
  }
  const active = sql`${cache.details}->>'superseded' is distinct from 'true'`;
  async function exercises(trackId: string) {
    const rows = await db
      .select()
      .from(cache)
      .where(
        and(
          owned,
          eq(cache.targetKind, "track_exercise"),
          eq(cache.trackId, trackId),
          active,
          notExists(newerCheckpoint(db)),
        ),
      );
    return new Map(
      rows.flatMap(({ exerciseId, contentHash, status, details }) =>
        exerciseId
          ? [
              [
                exerciseId,
                {
                  contentHash,
                  status,
                  findings: details && "findings" in details ? details.findings : [],
                  probes: details && "probes" in details && details.probes ? details.probes : [],
                },
              ] as const,
            ]
          : [],
      ),
    );
  }
  // Compute the private cache digest from the stored body, never from the Owner projection
  // (which intentionally hides answer keys). Neither this digest nor the keys are tool output.
  async function exerciseTargets(by: { trackId: string } | { exerciseId: string }) {
    const rows = await db
      .select({
        id: trackExercises.id,
        trackId: trackExercises.trackId,
        position: trackExercises.position,
        body: trackExercises.body,
        originalRevision: originalExerciseRevision,
        // Keep PostgreSQL precision across Runner calls, independent of application clocks.
        startedAt: sql<string>`statement_timestamp()::text`,
      })
      .from(trackExercises)
      .where(
        and(
          eq(trackExercises.userId, ownerId),
          "trackId" in by
            ? eq(trackExercises.trackId, by.trackId)
            : eq(trackExercises.id, by.exerciseId),
        ),
      )
      .orderBy(trackExercises.position);
    return rows.map(({ body, ...item }) => ({
      ...item,
      contentHash: exerciseVerificationHash(body),
      body: ownerBody(body),
    }));
  }
  async function ownsTrack(trackId: string) {
    const [row] = await db
      .select({ id: tracks.id })
      .from(tracks)
      .where(ownedId(tracks, ownerId, trackId));
    return !!row;
  }
  // Protect evidence from a slow Runner finishing after an author edited or
  // deleted the Exercise. Do not overwrite or clear a newer version's Steps.
  type CurrentExercise = Awaited<ReturnType<typeof exerciseTargets>>[number];
  async function ifCurrent(
    target: CurrentExercise,
    key: string | undefined,
    write: (tx: Connection) => Promise<void>,
  ) {
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({ body: trackExercises.body })
        .from(trackExercises)
        .where(
          and(
            eq(trackExercises.userId, ownerId),
            eq(trackExercises.trackId, target.trackId),
            eq(trackExercises.id, target.id),
            eq(originalExerciseRevision, target.originalRevision),
          ),
        )
        .for("update");
      if (!row || exerciseVerificationHash(row.body) !== target.contentHash) return false;
      // Read after acquiring the parent lock. A later-started check wins even if
      // the earlier Runner returns last. Only a whole check consumes siblings.
      const start = sql`${target.startedAt}::timestamptz`;
      const newerStep = tx
        .select({ found: sql`1` })
        .from(cp)
        .where(
          and(
            eq(cp.ownerId, ownerId),
            eq(cp.exerciseId, target.id),
            eq(cp.contentHash, target.contentHash),
            key === undefined ? undefined : eq(cp.stepKey, key),
            gt(cp.updatedAt, start),
          ),
        );
      const newerWhole = tx
        .select({ found: sql`1` })
        .from(cache)
        .where(
          and(
            owned,
            eq(cache.trackId, target.trackId),
            eq(cache.exerciseId, target.id),
            eq(cache.contentHash, target.contentHash),
            gt(cache.verifiedAt, start),
          ),
        );
      const [newer] = await newerWhole.unionAll(newerStep).limit(1);
      if (newer) return false;
      await write(tx);
      return true;
    });
  }
  async function save(
    target: Target,
    contentHash: string,
    status: Status,
    connection: Connection = db,
    verifiedAt = sql`clock_timestamp()`,
  ) {
    // Only the two composite parent FKs can reject this insert with 23503.
    // An Owner may delete the target while the Runner is still responding.
    // Keep that outcome in this response but do not recreate or cache the target.
    return !!(await referencedRow(
      connection
        .insert(cache)
        .values({ ...target, ownerId, contentHash, status, verifiedAt })
        .onConflictDoUpdate({
          target: [
            cache.ownerId,
            cache.targetKind,
            cache.lessonId,
            cache.blockId,
            cache.exerciseId,
          ],
          set: {
            contentHash,
            status,
            details: target.details,
            verifiedAt,
          },
          setWhere:
            target.targetKind === "code_block_output"
              ? and(owned, sql`${cache.verifiedAt} < excluded.verified_at`)
              : undefined,
        })
        .returning({ id: cache.id }),
    ));
  }
  return {
    blocks,
    async startBlock(lessonId: string, revision: number, blockId: string, contentHash: string) {
      // Capture the start of this execution, including retries after a budget wait.
      // Keep PostgreSQL precision and hold no locks while the Runner is working.
      const [start] = await db
        .select({ at: sql<string>`statement_timestamp()::text` })
        .from(lessons)
        .where(and(ownedId(lessons, ownerId, lessonId), eq(lessons.revision, revision)));
      if (!start) return;
      return async (check: OutputCheck) =>
        db.transaction(async (tx) => {
          const [lesson] = await tx
            .select({ revision: lessons.revision, blocks: lessons.blocks })
            .from(lessons)
            .where(ownedId(lessons, ownerId, lessonId))
            .for("update");
          if (!lesson) return false;
          const block = lesson.blocks.find((b) => b.id === blockId);
          if (
            lesson.revision !== revision ||
            block?.type !== "code" ||
            !block.runnable ||
            block.expectedOutput === undefined ||
            codeOutputVerificationHash(block) !== contentHash
          )
            return false;
          // A null exit orders inconclusive evidence against late replies. It
          // cannot certify a match or be replayed as a mismatch by blocks().
          return save(
            {
              targetKind: "code_block_output",
              lessonId,
              blockId,
              details: {
                exitCode: check.status === "not_verified" ? null : (check.exitCode ?? 0),
                ...(check.status === "mismatch" && { diff: check.diff }),
              },
            },
            contentHash,
            check.status === "match" ? "passed" : "failed",
            tx,
            sql`${start.at}::timestamptz`,
          );
        });
    },
    exercises,
    async checkpoints(exerciseId: string, hash: string) {
      const rows = await db
        .select()
        .from(cp)
        .where(
          and(eq(cp.ownerId, ownerId), eq(cp.exerciseId, exerciseId), eq(cp.contentHash, hash)),
        );
      // Inconclusive attempts supersede old evidence but cannot be replayed.
      return new Map(
        rows
          .filter(
            (row) =>
              !row.findings.some((f) => f.code === "exercise_not_verified") &&
              !row.probes.some((p) => p.status === "inconclusive"),
          )
          .map((row) => [row.stepKey, row]),
      );
    },
    async saveCheckpoint(
      target: CurrentExercise,
      stepKey: string,
      findings: Record<string, unknown>[],
      probes: ExerciseProbe[],
      fresh: boolean,
    ) {
      const values = {
        ownerId,
        trackId: target.trackId,
        exerciseId: target.id,
        stepKey,
        contentHash: target.contentHash,
        findings,
        probes,
        updatedAt: sql`${target.startedAt}::timestamptz`,
      };
      return ifCurrent(target, stepKey, async (tx) => {
        // Checkpoints are disposable. Retire the matching whole verdict under
        // the parent lock, including any older verdict whose only evidence of
        // supersession is about to be cleared or replaced by another hash.
        await tx
          .update(cache)
          .set({
            details: sql`coalesce(${cache.details}, '{"findings":[]}'::jsonb) || '{"superseded":true}'::jsonb`,
          })
          .where(
            and(
              owned,
              eq(cache.targetKind, "track_exercise"),
              eq(cache.trackId, target.trackId),
              eq(cache.exerciseId, target.id),
              active,
              or(eq(cache.contentHash, target.contentHash), exists(newerCheckpoint(tx))),
            ),
          );
        // Replace old checkpoints only when the first new result is ready.
        // A canceled recheck must never uncover a superseded whole pass.
        if (fresh)
          await tx
            .delete(cp)
            .where(
              and(
                eq(cp.ownerId, ownerId),
                eq(cp.exerciseId, target.id),
                sql`${cp.updatedAt} < ${target.startedAt}::timestamptz`,
              ),
            );
        await tx
          .insert(cp)
          .values(values)
          .onConflictDoUpdate({
            target: [cp.ownerId, cp.exerciseId, cp.stepKey],
            set: {
              contentHash: values.contentHash,
              findings,
              probes,
              updatedAt: values.updatedAt,
            },
          });
      });
    },
    async finishExercise(
      target: CurrentExercise,
      details: Extract<Target, { targetKind: "track_exercise" }>["details"],
      status: Status,
    ) {
      return ifCurrent(target, undefined, async (tx) => {
        await save(
          { targetKind: "track_exercise", trackId: target.trackId, exerciseId: target.id, details },
          target.contentHash,
          status,
          tx,
          sql`${target.startedAt}::timestamptz`,
        );
        // Keep #609's whole-Exercise verdict, but an inconclusive auxiliary
        // probe must not discard conclusive sibling Steps on a targeted retry.
        const retry = details?.probes
          ?.filter((p) => p.status === "inconclusive")
          .map((p) => p.stepId ?? "_single");
        await tx
          .delete(cp)
          .where(
            and(
              eq(cp.ownerId, ownerId),
              eq(cp.exerciseId, target.id),
              retry?.length ? inArray(cp.stepKey, retry) : undefined,
            ),
          );
      });
    },
    async exerciseTarget(exerciseId: string) {
      return (await exerciseTargets({ exerciseId }))[0];
    },
    async trackTargets(trackId: string) {
      if (await ownsTrack(trackId)) return exerciseTargets({ trackId });
    },
    save,
    async summary(trackId: string, visit?: (item: VerificationItem) => void) {
      if (!(await ownsTrack(trackId))) return;
      const [lessonRows, exerciseRows, exerciseCache, steps] = await Promise.all([
        db
          .select({ id: lessons.id, blocks: lessons.blocks })
          .from(lessons)
          .innerJoin(
            trackTopics,
            and(
              eq(trackTopics.userId, ownerId),
              eq(trackTopics.trackId, trackId),
              eq(trackTopics.topicId, lessons.topicId),
            ),
          )
          .where(eq(lessons.userId, ownerId)),
        db
          .select({ id: trackExercises.id, body: trackExercises.body })
          .from(trackExercises)
          .where(and(eq(trackExercises.userId, ownerId), eq(trackExercises.trackId, trackId))),
        exercises(trackId),
        db
          .selectDistinct({ id: cp.exerciseId, hash: cp.contentHash })
          .from(cp)
          .where(
            and(
              eq(cp.ownerId, ownerId),
              eq(cp.trackId, trackId),
              sql`jsonb_path_exists(${cp.findings}, '$[*] ? (@.code != "exercise_not_verified")')`,
            ),
          ),
      ]);
      const failedSteps = new Set(steps.map((step) => step.id + ":" + step.hash));
      const blockCache = await blocks(lessonRows.map(({ id }) => id));
      const codeBlockOutputs = { verified: 0, failed: 0, unverified: 0 };
      const trackExerciseCounts = { ...codeBlockOutputs };
      for (const lesson of lessonRows) {
        for (const block of lesson.blocks) {
          if (block.type === "code" && block.runnable && block.expectedOutput !== undefined) {
            const row = blockCache.get(lesson.id + ":" + block.id);
            const current =
              row?.contentHash === codeOutputVerificationHash(block) ? row : undefined;
            // The cached status records stdout equality. Readiness also requires a clean exit.
            const nonzeroExitCode = current?.status === "passed" && current.details.exitCode;
            const status = !current
              ? "unverified"
              : current.status === "failed" || nonzeroExitCode
                ? "failed"
                : "verified";
            codeBlockOutputs[status]++;
            visit?.({
              kind: "output",
              lessonId: lesson.id,
              id: block.id,
              status,
              ...(nonzeroExitCode && { nonzeroExitCode }),
            });
          }
        }
      }
      for (const exercise of exerciseRows) {
        const row = exerciseCache.get(exercise.id);
        const hash = exerciseVerificationHash(exercise.body);
        const status =
          row?.contentHash !== hash
            ? failedSteps.has(exercise.id + ":" + hash)
              ? "failed"
              : "unverified"
            : row.status === "failed"
              ? "failed"
              : row.probes.some((probe) => probe.status === "inconclusive")
                ? "unverified"
                : "verified";
        trackExerciseCounts[status]++;
        if (
          visit &&
          ("steps" in exercise.body ? exercise.body.steps : [exercise.body]).some(programTask)
        )
          visit({ kind: "exercise", id: exercise.id, status });
      }
      return { codeBlockOutputs, trackExercises: trackExerciseCounts };
    },
  };
}
