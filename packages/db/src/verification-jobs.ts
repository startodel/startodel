import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownedId } from "./owned.ts";
import { emptyVerificationSummary, tracks, trackVerificationJobs as jobs } from "./schema.ts";

type Job = typeof jobs.$inferSelect;
type Progress = Pick<
  Job,
  | "totalCodeBlocks"
  | "completedCodeBlocks"
  | "totalExercises"
  | "completedExercises"
  | "summary"
  | "currentTarget"
>;
const active = inArray(jobs.status, ["queued", "running"]);
const now = sql`clock_timestamp()`;
const stale = sql<boolean>`coalesce(${jobs.heartbeatAt},${jobs.createdAt}) < clock_timestamp()-interval '90 seconds'`;

function endWait(summary: Job["summary"], endedAtMs: number, partial = false) {
  const { waiting, waits } = summary;
  delete summary.waiting;
  // Jobs created before wait accounting have no reliable start or totals.
  if (!waits || waiting?.startedAtMs === undefined) return;
  const elapsed = Math.max(0, endedAtMs - waiting.startedAtMs);
  const reason = (waits.byReason[waiting.reason] ??= { count: 0, durationMs: 0 });
  for (const total of [waits, reason]) {
    total.count++;
    total.durationMs += elapsed;
  }
  if (partial) waits.partial = true;
}

export function verificationJobsForOwner(db: Connection, ownerId: string) {
  const owned = eq(jobs.ownerId, ownerId);
  const scope = (trackId: string) => and(owned, eq(jobs.trackId, trackId));
  const byId = (id: string) => and(owned, eq(jobs.id, id));
  async function progress(id: string, patch: Partial<Progress> = {}) {
    return (
      await db
        .update(jobs)
        .set({ ...patch, heartbeatAt: now })
        .where(and(byId(id), active))
        .returning({ id: jobs.id })
    )[0];
  }
  // Both a job id and an active Track select at most one row. Serialize the last
  // wait with progress and competing cancellation, timeout or recovery attempts.
  async function settle(
    target: string | { trackId: string; live: string[] },
    status: "canceled" | "completed" | "failed",
    error: string | null,
  ) {
    const stoppedAt = Date.now();
    const recovering = typeof target !== "string";
    const where = recovering
      ? and(
          scope(target.trackId),
          target.live.length ? notInArray(jobs.id, target.live) : undefined,
          stale,
        )
      : byId(target);
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: jobs.id, summary: jobs.summary, heartbeat: jobs.heartbeatAt, stale })
        .from(jobs)
        .where(and(where, active))
        .for("update");
      if (!row) return;
      // Only a heartbeat can attest to elapsed time after a worker disappears.
      const summary = row.summary.waiting ? row.summary : undefined;
      if (summary) {
        const lastSeen = row.heartbeat?.getTime() ?? 0;
        endWait(summary, row.stale ? lastSeen : stoppedAt, row.stale);
      }
      return (
        await tx
          .update(jobs)
          .set({
            status,
            error,
            summary,
            currentTarget: null,
            finishedAt: now,
            heartbeatAt: recovering ? undefined : now,
          })
          .where(and(byId(row.id), active))
          .returning()
      )[0];
    });
  }
  return {
    async get(id: string) {
      return (await db.select().from(jobs).where(byId(id)))[0];
    },
    async latest(trackId: string) {
      if (
        !(
          await db
            .select({ id: tracks.id })
            .from(tracks)
            .where(ownedId(tracks, ownerId, trackId))
        )[0]
      )
        return;
      return (
        (
          await db
            .select()
            .from(jobs)
            .where(scope(trackId))
            .orderBy(desc(jobs.createdAt), desc(jobs.id))
            .limit(1)
        )[0] ?? null
      );
    },
    async recover(trackId: string, live: string[]) {
      await settle({ trackId, live }, "failed", "server_restarted");
    },
    async create(trackId: string, recheck: boolean) {
      return db.transaction(async (tx) => {
        const [owner] = await tx
          .select({ id: tracks.id })
          .from(tracks)
          .where(ownedId(tracks, ownerId, trackId))
          .for("update");
        if (!owner) return;
        const [existing] = await tx
          .select()
          .from(jobs)
          .where(and(scope(trackId), active));
        if (existing) return { row: existing, deduplicated: true };
        const [row] = await tx
          .insert(jobs)
          .values({
            ownerId,
            trackId,
            status: "queued",
            recheck,
            summary: {
              ...emptyVerificationSummary(),
              waits: { count: 0, durationMs: 0, byReason: {} },
            },
          })
          .returning();
        return { row: row!, deduplicated: false };
      });
    },
    async claim(id: string) {
      return (
        await db
          .update(jobs)
          .set({ status: "running", startedAt: now, heartbeatAt: now })
          .where(and(byId(id), eq(jobs.status, "queued")))
          .returning()
      )[0];
    },
    progress,
    async setWaiting(
      id: string,
      summary: Job["summary"],
      waiting: Job["summary"]["waiting"] | null,
    ) {
      if (waiting) summary.waiting = waiting;
      else endWait(summary, Date.now());
      return progress(id, { summary });
    },
    async finish(
      id: string,
      status: "canceled" | "completed" | "failed",
      error: string | null = null,
    ) {
      return settle(id, status, error);
    },
  };
}
