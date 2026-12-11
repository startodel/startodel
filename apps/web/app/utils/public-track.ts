import type { IndexTag } from "../composables/useIndexTag";
import {
  studyOrder,
  type LessonEffort,
  type PublicLessonSummary,
  type PublicTopic,
} from "@startodel/core";
import type { BoardEdge } from "../ui-types/board";

type Topic = Pick<PublicTopic, "slug" | "title" | "summary" | "objectives"> & {
  lessons: (Pick<PublicLessonSummary, "id" | "title"> & { effort?: LessonEffort })[];
};

export function publicBoardTopics<T extends Pick<PublicTopic, "slug" | "title">>(
  indexTag: IndexTag,
  topics: T[],
  edges: BoardEdge[],
) {
  const ordered = studyOrder(
    topics.map((topic) => ({ ...topic, id: topic.slug })),
    edges,
  );
  return ordered.map((topic, index) => ({
    ...topic,
    tag: indexTag("topic", index + 1),
    level: 0,
    lessonCount: 0,
    readCount: 0,
  }));
}

/** Study time and practice of several Lessons together. Lessons without an estimate add nothing. */
export function totalEffort(parts: (LessonEffort | undefined)[]): LessonEffort {
  const total = { minutes: 0, questions: 0, exercises: 0 };
  for (const part of parts) {
    total.minutes += part?.minutes ?? 0;
    total.questions += part?.questions ?? 0;
    total.exercises += part?.exercises ?? 0;
  }
  return total;
}

/** The board, syllabus and Course metadata share one order and the same Lesson destinations. */
export function publicTrackTopics(
  indexTag: IndexTag,
  topics: Topic[],
  edges: BoardEdge[],
  lessonLink: (id: string) => { to: string; locale?: "en" | "ru" } | undefined,
) {
  return publicBoardTopics(indexTag, topics, edges).map(({ lessons, ...topic }) => ({
    ...topic,
    effort: totalEffort(lessons.map((lesson) => lesson.effort)),
    lessons: lessons.map(({ id, title, effort }) => ({
      id,
      title,
      minutes: effort?.minutes,
      ...lessonLink(id),
    })),
  }));
}

/**
 * Where the Track Graph ends: the Topics that no other Topic depends on, in study order.
 * A Track whose edges single out no such Topic ends at its last one.
 */
export function finalTopics<T extends { id: string }>(topics: T[], edges: BoardEdge[]) {
  const ids = new Set(topics.map((topic) => topic.id));
  const sources = new Set(edges.filter((edge) => ids.has(edge.to)).map((edge) => edge.from));
  const sinks = topics.filter((topic) => !sources.has(topic.id));
  return sinks.length && sinks.length < topics.length ? sinks : topics.slice(-1);
}
