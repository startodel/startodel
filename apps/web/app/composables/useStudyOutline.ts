import { studyOrder } from "@startodel/core";
import type { BoardEdge, BoardTopic } from "../ui-types/board";

export interface StudyOutline {
  slug: string;
  current: string;
  mastery: number;
  topics: Pick<BoardTopic, "id" | "title" | "level">[];
  edges: BoardEdge[];
}

// Scope the outline to one shell, including when several examples share a page.
const key: InjectionKey<ShallowRef<StudyOutline | undefined>> = Symbol("studyOutline");

export function provideStudyOutline() {
  provide(key, shallowRef<StudyOutline>());
}

export function useRailOutline() {
  return inject(key, undefined);
}

export function useStudyOutline(source: () => StudyOutline | undefined) {
  const outline = useRailOutline();
  if (!outline) return;
  onMounted(() => {
    watch(
      source,
      (data, _, onCleanup) => {
        if (!data) return;
        const active = { ...data, topics: studyOrder(data.topics, data.edges) };
        outline.value = active;
        onCleanup(() => {
          if (outline.value === active) outline.value = undefined;
        });
      },
      { immediate: true },
    );
  });
}
