import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownedId } from "./owned.ts";
import { tracks, trackVerificationJobs as jobs } from "./schema.ts";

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

export function verificationJobsForOwner(db: Connection, ownerId: string) {
  const owned = eq(jobs.ownerId, ownerId);
  const scope = (trackId: string) => and(owned, eq(jobs.trackId, trackId));
  const byId = (id: string) => and(owned, eq(jobs.id, id));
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
      await db
        .update(jobs)
        .set({ status: "failed", error: "server_restarted", currentTarget: null, finishedAt: now })
        .where(
          and(
            scope(trackId),
            active,
            live.length ? notInArray(jobs.id, live) : undefined,
            sql`coalesce(${jobs.heartbeatAt},${jobs.createdAt}) < clock_timestamp()-interval '90 seconds'`,
          ),
        );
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
          .values({ ownerId, trackId, status: "queued", recheck })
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
    async progress(id: string, patch: Partial<Progress> = {}) {
      return (
        await db
          .update(jobs)
          .set({ ...patch, heartbeatAt: now })
          .where(and(byId(id), active))
          .returning({ id: jobs.id })
      )[0];
    },
    async finish(
      id: string,
      status: "canceled" | "completed" | "failed",
      error: string | null = null,
    ) {
      return (
        await db
          .update(jobs)
          .set({ status, error, currentTarget: null, finishedAt: now, heartbeatAt: now })
          .where(and(byId(id), active))
          .returning()
      )[0];
    },
  };
}
