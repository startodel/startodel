import { readableTrack, readableTopic, studyTopicsForAnchor } from "./enrollment.ts";
import { sql, and, eq, inArray } from "drizzle-orm";
import { visibleTo, workspaceTrackColumns } from "./owned.ts";
import type { Connection } from "./index.ts";
import { topics, trackTopics, tracks } from "./schema.ts";

/** Tracks and Topics a reader needs when choosing the Reading Language of a page. */
export function readingForUser(db: Connection, userId: string) {
  function tracksForTopic(topicId: string, practice = false) {
    return db
      .select(workspaceTrackColumns(userId))
      .from(trackTopics)
      .innerJoin(tracks, and(readableTrack(userId), eq(tracks.id, trackTopics.trackId)))
      .where(
        practice
          ? sql`${trackTopics.topicId} in (${studyTopicsForAnchor(userId, topicId)})`
          : eq(trackTopics.topicId, topicId),
      )
      .orderBy(tracks.createdAt, tracks.id);
  }
  return {
    tracksForTopic,
    /** The Track this Topic was opened from, otherwise the earliest Track that contains it. */
    async trackForTopic(topicId: string, ref?: string, practice = false) {
      const list = await tracksForTopic(topicId, practice);
      if (!list.length) return;
      if (!ref) return list[0];
      const lowered = ref.toLowerCase();
      return list.find((track) => track.id === lowered || track.slug === ref) ?? list[0];
    },
    topicsByIds(ids: string[]) {
      if (!ids.length) return Promise.resolve([]);
      return db
        .select()
        .from(topics)
        .where(and(readableTopic(userId, topics.userId, topics.id), inArray(topics.id, ids)))
        .then((rows) => rows.map((row) => visibleTo(userId, row)));
    },
    tracksByIds(ids: string[]) {
      if (!ids.length) return Promise.resolve([]);
      return db
        .select(workspaceTrackColumns(userId))
        .from(tracks)
        .where(and(readableTrack(userId), inArray(tracks.id, ids)));
    },
  };
}
