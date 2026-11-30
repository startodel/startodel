import { COMPLETE_LEVEL } from "./review.ts";
import { studyOrder } from "./study-order.ts";

/**
 * A Topic is blocked while any incoming TopicEdge has a source below Mastery 2.
 * A source missing from the level lookup counts as 0, the same way the Track board does.
 */
export function isTopicBlocked(
  topicId: string,
  levelOf: (id: string) => number | undefined,
  edges: readonly { from: string; to: string }[],
): boolean {
  return edges.some((edge) => edge.to === topicId && (levelOf(edge.from) ?? 0) < COMPLETE_LEVEL);
}

/**
 * Incoming sources below Mastery 2 that belong to `topics`, prerequisites first.
 * Ties keep the given order. A source the list does not contain still blocks the Topic
 * through {@link isTopicBlocked}, and is left out here because there is nothing to link.
 */
export function unmetPrerequisites<T extends { id: string; level: number }>(
  topicId: string,
  topics: readonly T[],
  edges: readonly { from: string; to: string }[],
): T[] {
  const level = new Map(topics.map((topic) => [topic.id, topic.level]));
  const incoming = new Set<string>();
  for (const edge of edges) {
    if (edge.to !== topicId || edge.from === topicId || !level.has(edge.from)) continue;
    if (level.get(edge.from)! < COMPLETE_LEVEL) incoming.add(edge.from);
  }
  return studyOrder([...topics], edges).filter((topic) => incoming.has(topic.id));
}
