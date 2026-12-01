import { and, eq, inArray } from "drizzle-orm";
import { ownerTrackColumns } from "./owned.ts";
import type { Connection } from "./index.ts";
import { topics, trackTopics, tracks } from "./schema.ts";

/** Tracks and Topics a reader needs when choosing the Reading Language of a page. */
export function readingForUser(db: Connection, userId: string) {
  function tracksForTopic(topicId: string) {
    return db
      .select(ownerTrackColumns)
      .from(trackTopics)
      .innerJoin(tracks, and(eq(tracks.userId, userId), eq(tracks.id, trackTopics.trackId)))
      .where(and(eq(trackTopics.userId, userId), eq(trackTopics.topicId, topicId)))
      .orderBy(tracks.createdAt, tracks.id);
  }
  return {
    tracksForTopic,
    /** The Track this Topic was opened from, otherwise the earliest Track that contains it. */
    async trackForTopic(topicId: string, ref?: string) {
      const list = await tracksForTopic(topicId);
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
        .where(and(eq(topics.userId, userId), inArray(topics.id, ids)));
    },
    tracksByIds(ids: string[]) {
      if (!ids.length) return Promise.resolve([]);
      return db
        .select(ownerTrackColumns)
        .from(tracks)
        .where(and(eq(tracks.userId, userId), inArray(tracks.id, ids)));
    },
  };
}
