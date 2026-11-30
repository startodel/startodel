import { unmetPrerequisites } from "@startodel/core";
import { topicStates, type BoardEdge, type BoardTopic } from "../ui-types/board";

/** Prerequisites to show before a blocked Topic's Lesson. Absent when the Lesson opens as usual. */
export function lessonLock(
  topicId: string,
  topics: BoardTopic[],
  edges: BoardEdge[],
  opened: boolean,
) {
  if (opened || topicStates(topics, edges).get(topicId) !== "blocked") return;
  const unmet = unmetPrerequisites(topicId, topics, edges);
  if (!unmet.length) return;
  return unmet.map((topic) => ({ id: topic.id, title: topic.title }));
}
