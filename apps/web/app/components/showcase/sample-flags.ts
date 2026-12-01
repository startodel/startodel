import type { FlagStatus } from "@startodel/core";
import type { InboxFlag, PersonalFlag, LessonFeedback } from "../../ui-types/comments";

export function useSampleFlags() {
  const { t } = useI18n();
  const states = reactive(new Map<string, FlagStatus>());
  const inbox = computed<InboxFlag[]>(() => {
    const lesson = {
      trackId: "sql",
      trackSlug: "sql",
      trackTitle: "PostgreSQL",
      topicId: "plans",
      topicTitle: "EXPLAIN",
      lessonId: "cost",
      lessonTitle: t("showcase.flags.lesson"),
    };
    return [
      {
        ...lesson,
        id: "example-cost",
        blockId: "cost",
        kind: "unclear",
        comment: t("showcase.flags.question"),
        excerpt: t("showcase.flags.excerpt"),
        login: "mira",
        fromFork: true,
        createdAt: "2026-10-12T10:00:00Z",
        status: states.get("example-cost") ?? "open",
      },
      {
        ...lesson,
        id: "example-version",
        blockId: null,
        kind: "outdated",
        comment: t("showcase.flags.version"),
        excerpt: null,
        login: "dkim",
        fromFork: false,
        createdAt: "2026-10-11T08:30:00Z",
        status: states.get("example-version") ?? "resolved",
      },
    ];
  });
  const mine = ref<PersonalFlag[]>([
    { id: "example-cost", blockId: "cost", kind: "unclear", comment: t("showcase.flags.question") },
  ]);
  const feedback = computed<LessonFeedback>(() => ({
    flags: mine.value,
    async save({ blockId, kind, comment }) {
      const id = (blockId ?? "lesson") + "-" + kind;
      mine.value = [
        ...mine.value.filter((f) => f.blockId !== (blockId ?? null) || f.kind !== kind),
        { id, blockId: blockId ?? null, kind, comment: comment ?? "" },
      ];
    },
    async withdraw(id) {
      mine.value = mine.value.filter((f) => f.id !== id);
    },
  }));
  return { inbox, feedback, change: (id: string, status: FlagStatus) => states.set(id, status) };
}
