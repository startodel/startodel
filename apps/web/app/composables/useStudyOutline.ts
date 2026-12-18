import type { Programme, LinkTarget } from "../ui-types/nav";

export interface StudyOutline extends Programme {
  slug: string;
  title: string;
  current?: string;
  mastery?: number;
  lessonId?: string;
  lessonTo?: (id: string) => LinkTarget;
  topicTo?: (id: string) => LinkTarget;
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
  // Only the visible page should drive the rail when switching cached Track tabs.
  const active = ref(true);
  onActivated(() => {
    active.value = true;
  });
  onDeactivated(() => {
    active.value = false;
  });
  onMounted(() => {
    watch(
      () => (active.value ? source() : undefined),
      (data, _, onCleanup) => {
        if (!data) return;
        outline.value = data;
        onCleanup(() => {
          if (outline.value === data) outline.value = undefined;
        });
      },
      { immediate: true },
    );
  });
}
