import { checkTrack, type TrackGraphEdge } from "@startodel/core";
import { and, eq, inArray } from "drizzle-orm";
import type { Connection } from "./index.ts";
import type { CatalogKey } from "./owned.ts";
import { lessons } from "./schema.ts";

type Graph = {
  track: { description: string | null };
  topics: { id: string; slug: string }[];
  edges: { fromTopicId: string; toTopicId: string }[];
};

export function trackChecks(
  db: Connection,
  userId: string,
  getTrackGraph: (ref: CatalogKey) => Promise<Graph | undefined>,
) {
  return {
    async checkTrack(ref: CatalogKey, proposedEdges?: readonly TrackGraphEdge[]) {
      const graph = await getTrackGraph(ref);
      if (!graph) return;
      const topicIds = graph.topics.map((topic) => topic.id);
      const rows = topicIds.length
        ? await db
            .select({
              id: lessons.id,
              topicId: lessons.topicId,
              title: lessons.title,
              blocks: lessons.blocks,
            })
            .from(lessons)
            .where(and(eq(lessons.userId, userId), inArray(lessons.topicId, topicIds)))
            .orderBy(lessons.position, lessons.id)
        : [];
      const slugOf = new Map(graph.topics.map((topic) => [topic.id, topic.slug]));
      return checkTrack({
        topics: graph.topics.map((topic) => topic.slug),
        edges: graph.edges.flatMap((edge) => {
          const from = slugOf.get(edge.fromTopicId);
          const to = slugOf.get(edge.toTopicId);
          return from && to ? [{ from, to }] : [];
        }),
        proposedEdges,
        description: graph.track.description,
        topicsContent: graph.topics.map((topic) => ({
          slug: topic.slug,
          topicId: topic.id,
          lessons: rows
            .filter((row) => row.topicId === topic.id)
            .map((row) => ({ id: row.id, title: row.title, blocks: row.blocks })),
        })),
      });
    },
  };
}
