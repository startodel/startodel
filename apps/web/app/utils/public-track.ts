import type { IndexTag } from "../composables/useIndexTag";
import { studyOrder, type PublicLessonSummary, type PublicTopic } from "@startodel/core";
import type { BoardEdge } from "../ui-types/board";

type Topic = Pick<PublicTopic, "slug" | "title" | "summary"> & {
  lessons: Pick<PublicLessonSummary, "id" | "title">[];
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
  return ordered.map((topic, index) => ({ ...topic, tag: indexTag("topic", index + 1), level: 0 }));
}

/** The board, syllabus and Course metadata share one order and the same Lesson destinations. */
export function publicTrackTopics(
  indexTag: IndexTag,
  topics: Topic[],
  edges: BoardEdge[],
  lessonLink: (id: string) => { to: string; locale?: "en" | "ru" } | undefined,
) {
  const numbered = publicBoardTopics(indexTag, topics, edges).map(({ lessons, ...topic }) => ({
    ...topic,
    lessons: lessons.map(({ id, title }) => ({ id, title, ...lessonLink(id) })),
  }));
  return numbered.map((topic) => {
    const incoming = new Set(edges.filter(({ to }) => to === topic.id).map(({ from }) => from));
    return { ...topic, prerequisites: numbered.filter(({ id }) => incoming.has(id)) };
  });
}
