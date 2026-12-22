import {
  codeOutputVerificationHash,
  exerciseVerificationHash,
  programTask,
  type VerificationItem,
} from "@startodel/core";
import type { ExerciseProbe } from "./schema.ts";
import { and, eq, inArray, sql } from "drizzle-orm";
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
import { ownerBody } from "./exercise-translation.ts";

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
        lessonId && blockId && details && "exitCode" in details
          ? [[lessonId + ":" + blockId, { contentHash, status, details }] as const]
          : [],
      ),
    );
  }
  async function exercises(trackId: string) {
    const rows = await db
      .select()
      .from(cache)
      .where(and(owned, eq(cache.targetKind, "track_exercise"), eq(cache.trackId, trackId)));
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
  type CurrentExercise = { id: string; trackId: string; contentHash: string };
  async function ifCurrent<T>(target: CurrentExercise, write: (tx: Connection) => Promise<T>) {
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({ body: trackExercises.body })
        .from(trackExercises)
        .where(
          and(
            eq(trackExercises.userId, ownerId),
            eq(trackExercises.trackId, target.trackId),
            eq(trackExercises.id, target.id),
          ),
        )
        .for("update");
      if (row && exerciseVerificationHash(row.body) === target.contentHash) return write(tx);
    });
  }
  function clear(tx: Connection, id: string) {
    return tx.delete(cp).where(and(eq(cp.ownerId, ownerId), eq(cp.exerciseId, id)));
  }
  async function save(
    target: Target,
    contentHash: string,
    status: Status,
    connection: Connection = db,
  ) {
    // Only the two composite parent FKs can reject this insert with 23503.
    // An Owner may delete the target while the Runner is still responding.
    // Keep that outcome in this response but do not recreate or cache the target.
    return !!(await referencedRow(
      connection
        .insert(cache)
        .values({ ...target, ownerId, contentHash, status })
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
            verifiedAt: sql`clock_timestamp()`,
          },
        })
        .returning({ id: cache.id }),
    ));
  }
  return {
    blocks,
    exercises,
    async checkpoints(exerciseId: string, hash: string) {
      const rows = await db
        .select()
        .from(cp)
        .where(
          and(eq(cp.ownerId, ownerId), eq(cp.exerciseId, exerciseId), eq(cp.contentHash, hash)),
        );
      return new Map(rows.map((row) => [row.stepKey, row]));
    },
    async saveCheckpoint(
      target: CurrentExercise,
      stepKey: string,
      findings: Record<string, unknown>[],
      probes: ExerciseProbe[],
    ) {
      const values = {
        ownerId,
        trackId: target.trackId,
        exerciseId: target.id,
        stepKey,
        contentHash: target.contentHash,
        findings,
        probes,
      };
      return ifCurrent(
        target,
        async (tx) =>
          !!(
            await tx
              .insert(cp)
              .values(values)
              .onConflictDoUpdate({
                target: [cp.ownerId, cp.exerciseId, cp.stepKey],
                set: {
                  contentHash: values.contentHash,
                  findings,
                  probes,
                  updatedAt: sql`clock_timestamp()`,
                },
              })
              .returning({ id: cp.exerciseId })
          )[0],
      );
    },
    async clearCheckpoints(target: CurrentExercise) {
      await ifCurrent(target, async (tx) => {
        await clear(tx, target.id);
      });
    },
    async finishExercise(
      target: CurrentExercise,
      details: Extract<Target, { targetKind: "track_exercise" }>["details"],
      status: Status,
    ) {
      await ifCurrent(target, async (tx) => {
        await save(
          { targetKind: "track_exercise", trackId: target.trackId, exerciseId: target.id, details },
          target.contentHash,
          status,
          tx,
        );
        // Keep #609's whole-Exercise verdict, but an inconclusive auxiliary
        // probe must not discard conclusive sibling Steps on a targeted retry.
        if (!details?.probes?.some((probe) => probe.status === "inconclusive"))
          await clear(tx, target.id);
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
      const [lessonRows, exerciseRows, exerciseCache] = await Promise.all([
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
      ]);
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
            const status =
              !current || current.details.exitCode === null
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
            ? "unverified"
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
