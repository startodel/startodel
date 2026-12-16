import { blockHash, TrackExerciseInput } from "@startodel/core";
import { and, between, count, eq, getTableColumns, inArray, ne, sql } from "drizzle-orm";
import { checkRevision } from "./content-write.ts";
import type { Connection } from "./index.ts";
import { ownedId } from "./owned.ts";
import {
  lessons,
  trackExerciseLessons as links,
  trackExercises,
  tracks,
  trackTopics,
} from "./schema.ts";

export function trackExercisesForOwner(db: Connection, userId: string) {
  const inTrack = (trackId: string) =>
    and(eq(trackExercises.userId, userId), eq(trackExercises.trackId, trackId));

  function read(connection: Connection) {
    const ids = (kind: typeof links.$inferSelect.kind) =>
      sql<string[]>`coalesce(array_agg(${links.lessonId} order by ${links.position})
        filter (where ${links.kind} = ${kind}), '{}')`;
    return connection
      .select({
        ...getTableColumns(trackExercises),
        unlockedBy: ids("unlockedBy"),
        relatedLessons: ids("relatedLessons"),
      })
      .from(trackExercises)
      .leftJoin(links, and(eq(links.userId, userId), eq(links.exerciseId, trackExercises.id)))
      .groupBy(trackExercises.id)
      .orderBy(trackExercises.position);
  }

  function withHash(row: Awaited<ReturnType<typeof read>>[number]) {
    return { ...row, hash: blockHash(row.body) };
  }

  async function getTrackExercise(id: string, connection: Connection) {
    const [row] = await read(connection).where(ownedId(trackExercises, userId, id));
    return row && withHash(row);
  }

  function write(
    target: { trackId: string } | { exerciseId: string; expectedRevision?: number },
    patch: Partial<TrackExerciseInput>,
  ) {
    return db.transaction(async (tx) => {
      // Serialize inserts and moves before reading the current order or checking a revision.
      const parent =
        "trackId" in target
          ? eq(tracks.id, target.trackId)
          : inArray(
              tracks.id,
              tx
                .select({ id: trackExercises.trackId })
                .from(trackExercises)
                .where(ownedId(trackExercises, userId, target.exerciseId)),
            );
      const [track] = await tx
        .select({ id: tracks.id })
        .from(tracks)
        .where(and(eq(tracks.userId, userId), parent))
        .for("update");
      if (!track) return;
      const trackId = track.id;
      const current =
        "exerciseId" in target ? await getTrackExercise(target.exerciseId, tx) : undefined;
      if ("exerciseId" in target) {
        if (!current) return;
        checkRevision("Track Exercise", current, target.expectedRevision);
      }
      // Validate placement independently. Never feed an operator body back
      // through the author schema for an edit that does not replace it.
      const placement = TrackExerciseInput.omit({ body: true }).parse({
        unlockedBy: patch.unlockedBy ?? current?.unlockedBy,
        relatedLessons: patch.relatedLessons ?? current?.relatedLessons,
        position: patch.position ?? current?.position,
      });
      const { unlockedBy, relatedLessons = unlockedBy } = placement;
      const body =
        current?.migration === "legacy" && patch.body === undefined
          ? current.body
          : TrackExerciseInput.shape.body.parse(
              patch.body === undefined ? current?.body : patch.body,
            );
      const ids = new Set([...unlockedBy, ...relatedLessons]);
      const members = await tx
        .select({ id: lessons.id, topicId: lessons.topicId })
        .from(lessons)
        .innerJoin(
          trackTopics,
          and(
            eq(trackTopics.userId, userId),
            eq(trackTopics.trackId, trackId),
            eq(trackTopics.topicId, lessons.topicId),
          ),
        )
        .where(and(eq(lessons.userId, userId), inArray(lessons.id, [...ids])))
        .for("share");
      if (members.length !== ids.size)
        throw new RangeError("Link only distinct Lessons from this Track");
      const topicOf = new Map(members.map(({ id, topicId }) => [id, topicId]));
      const [size] = await tx
        .select({ total: count() })
        .from(trackExercises)
        .where(inTrack(trackId));
      const from = current?.position ?? size!.total;
      const position = placement.position ?? from;
      if (position >= size!.total + (current ? 0 : 1))
        throw new RangeError("Position outside the Track");
      const changes = { updatedAt: new Date(), revision: sql`${trackExercises.revision} + 1` };
      // Migration 0046 defers the unique position check until the move is complete.
      if (from !== position) {
        await tx
          .update(trackExercises)
          .set({
            ...changes,
            position: sql`${trackExercises.position} + ${from < position ? -1 : 1}`,
          })
          .where(
            and(
              inTrack(trackId),
              between(trackExercises.position, Math.min(from, position), Math.max(from, position)),
              current && ne(trackExercises.id, current.id),
            ),
          );
      }
      const [row] = current
        ? await tx
            .update(trackExercises)
            .set({
              ...changes,
              position,
              ...(patch.body !== undefined && { body, migration: null }),
            })
            .where(ownedId(trackExercises, userId, current.id))
            .returning()
        : await tx.insert(trackExercises).values({ userId, trackId, position, body }).returning();
      const exerciseId = row!.id;
      if (current)
        await tx
          .delete(links)
          .where(and(eq(links.userId, userId), eq(links.exerciseId, exerciseId)));
      await tx.insert(links).values(
        (["unlockedBy", "relatedLessons"] as const).flatMap((kind) =>
          (kind === "unlockedBy" ? unlockedBy : relatedLessons).map((lessonId, position) => ({
            userId,
            trackId,
            exerciseId,
            topicId: topicOf.get(lessonId)!,
            lessonId,
            kind,
            position,
          })),
        ),
      );
      return withHash({ ...row!, unlockedBy, relatedLessons });
    });
  }

  return {
    getTrackExercise: (id: string) => getTrackExercise(id, db),
    async listTrackExercises(trackId: string) {
      const [track] = await db
        .select({ id: tracks.id })
        .from(tracks)
        .where(ownedId(tracks, userId, trackId));
      if (!track) return;
      return (await read(db).where(inTrack(trackId))).map(withHash);
    },
    createTrackExercise(trackId: string, input: TrackExerciseInput) {
      return write({ trackId }, input);
    },
    updateTrackExercise(
      exerciseId: string,
      patch: Partial<TrackExerciseInput>,
      expectedRevision?: number,
    ) {
      return write({ exerciseId, expectedRevision }, patch);
    },
  };
}
