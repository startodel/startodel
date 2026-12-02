import { studyOrder } from "./study-order.ts";

export interface TopicReading {
  lessonCount: number;
  readCount: number;
}

export function isTopicComplete({ lessonCount, readCount }: TopicReading) {
  return lessonCount > 0 && readCount === lessonCount;
}

export const PREREQUISITE_MASTERY_LEVEL = 2;

/** Reading completes a prerequisite. Earned Mastery also unlocks its dependents,
 * including when the Topic is empty or gains a new Lesson. See ADR 0035. */
export function satisfiesPrerequisite(topic: TopicReading & { level: number }) {
  return isTopicComplete(topic) || topic.level >= PREREQUISITE_MASTERY_LEVEL;
}

export function isTopicBlocked(
  topicId: string,
  topicOf: (id: string) => (TopicReading & { level: number }) | undefined,
  edges: readonly { from: string; to: string }[],
): boolean {
  return edges.some((edge) => {
    if (edge.to !== topicId) return false;
    const source = topicOf(edge.from);
    return !source || !satisfiesPrerequisite(source);
  });
}

/** Known, unmet prerequisites in study order. */
export function unmetPrerequisites<T extends TopicReading & { id: string; level: number }>(
  topicId: string,
  topics: readonly T[],
  edges: readonly { from: string; to: string }[],
): T[] {
  const sources = new Set(
    edges.filter((e) => e.to === topicId && e.from !== topicId).map((e) => e.from),
  );
  return studyOrder([...topics], edges).filter(
    (t) => sources.has(t.id) && !satisfiesPrerequisite(t),
  );
}

export type TrackNextAction =
  | { kind: "lesson"; lessonId: string; started: boolean }
  | { kind: "finished" }
  | { kind: "awaiting_author" };

export function trackNextAction(
  topics: readonly (TopicReading & {
    level: number;
    blocked: boolean;
    firstUnreadId: string | null;
  })[],
): TrackNextAction {
  const unfinished = topics.filter((topic) => !isTopicComplete(topic));
  if (topics.length && !unfinished.length) return { kind: "finished" };
  const next = unfinished.find(
    (topic) => !topic.blocked && (topic.lessonCount > 0 || !satisfiesPrerequisite(topic)),
  );
  return next?.firstUnreadId
    ? {
        kind: "lesson",
        lessonId: next.firstUnreadId,
        started: topics.some((topic) => topic.readCount > 0),
      }
    : { kind: "awaiting_author" };
}
