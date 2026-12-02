import { isTopicComplete, unmetPrerequisites, type TopicReading } from "@startodel/core";
import type { BoardEdge } from "../ui-types/board";

/** Known unmet prerequisites, in study order, until the learner opens the Topic. */
export function lessonLock<T extends TopicReading & { id: string; level: number }>(
  topicId: string,
  topics: T[],
  edges: BoardEdge[],
  opened: boolean,
) {
  const topic = topics.find((item) => item.id === topicId);
  if (opened || !topic || isTopicComplete(topic)) return;
  const unmet = unmetPrerequisites(topicId, topics, edges);
  return unmet.length ? unmet : undefined;
}
