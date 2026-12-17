import { and, eq, notExists, sql } from "drizzle-orm";
import type { Transaction } from "./owned.ts";
import { trackExerciseLessons as links, trackTopics } from "./schema.ts";

// Call after locking the target. Detach is scoped to one Track; deleting a Lesson
// or a Topic must report links across every Track that shares it.
export async function linkedExerciseList(
  tx: Transaction,
  userId: string,
  target:
    | { lessonId: string; destinationTopicId?: string }
    | { topicId: string }
    | { trackId: string; topicId: string },
) {
  const exercises = await tx
    .select({
      trackId: links.trackId,
      exerciseId: links.exerciseId,
      kinds: sql<string>`string_agg(distinct ${links.kind}, ' and ' order by ${links.kind} desc)`,
    })
    .from(links)
    .where(
      and(
        eq(links.userId, userId),
        "lessonId" in target
          ? eq(links.lessonId, target.lessonId)
          : eq(links.topicId, target.topicId),
        "trackId" in target ? eq(links.trackId, target.trackId) : undefined,
        "lessonId" in target && target.destinationTopicId
          ? notExists(
              tx
                .select({ id: trackTopics.trackId })
                .from(trackTopics)
                .where(
                  and(
                    eq(trackTopics.userId, userId),
                    eq(trackTopics.trackId, links.trackId),
                    eq(trackTopics.topicId, target.destinationTopicId),
                  ),
                ),
            )
          : undefined,
      ),
    )
    .groupBy(links.trackId, links.exerciseId)
    .orderBy(links.trackId, links.exerciseId);
  return exercises
    .map(({ exerciseId, trackId, kinds }) =>
      "trackId" in target
        ? `${exerciseId} (${kinds})`
        : `${exerciseId} (Track ${trackId}: ${kinds})`,
    )
    .join("; ");
}
