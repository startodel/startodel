import { studyOrder } from "./study-order.ts";

export interface TopicReading {
  lessonCount: number;
  readCount: number;
}

export function isTopicComplete({ lessonCount, readCount }: TopicReading) {
  return lessonCount > 0 && readCount === lessonCount;
}

/** Unread Lessons, a catalog the learner has read, or no Lesson read yet.
 * Optional Exercises are not part of this check. */
export function classifyReading(topics: readonly TopicReading[]) {
  if (topics.some((topic) => topic.readCount < topic.lessonCount)) return "blocked" as const;
  if (topics.some((topic) => topic.readCount > 0)) return "complete" as const;
  return "empty" as const;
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

interface TrackTopicReading extends TopicReading {
  level: number;
  blocked: boolean;
  firstUnreadId: string | null;
}

export function trackNextActionWithTopic<T extends TrackTopicReading>(topics: readonly T[]) {
  const unfinished = topics.filter((topic) => !isTopicComplete(topic));
  if (topics.length && !unfinished.length)
    return { action: { kind: "finished" } as const, topic: undefined };
  const ready = unfinished.filter((topic) => !topic.blocked);
  const topic = ready.find((t) => t.lessonCount > 0 || !satisfiesPrerequisite(t)) ?? ready[0];
  if (topic?.firstUnreadId)
    return {
      action: {
        kind: "lesson",
        lessonId: topic.firstUnreadId,
        started: topics.some((t) => t.readCount > 0),
      } as const,
      topic,
    };
  return { action: { kind: "awaiting_author" } as const, topic };
}

export function trackNextAction(topics: readonly TrackTopicReading[]): TrackNextAction {
  return trackNextActionWithTopic(topics).action;
}
