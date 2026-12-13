import type { BoardEdge, BoardTopic } from "../ui-types/board";

const edges: BoardEdge[] = ["second", "topic", "fourth"].flatMap((id) => [
  { from: "first", to: id },
  { from: id, to: "next" },
]);

export function useLandingSample() {
  const { t } = useI18n();
  const indexTag = useIndexTag();
  const subjects = computed(
    () =>
      [
        { id: "photo", label: t("home.photo.name"), icon: "image", correct: 1 },
        { id: "typescript", label: t("home.typescript.name"), icon: "code", correct: 2 },
        { id: "english", label: t("home.english.name"), icon: "globe", correct: 0 },
        { id: "history", label: t("home.history.name"), icon: "lesson", correct: 1 },
      ] as const,
  );
  const subject = ref<(typeof subjects.value)[number]["id"]>("photo");
  const selected = ref("topic");
  const answer = ref<number>();
  const sample = computed(() => {
    const current = subjects.value.find((item) => item.id === subject.value)!;
    return {
      ...current,
      topic: t(`home.${subject.value}.topic`),
      lesson: t(`home.${subject.value}.lesson`),
      theory: t(`home.${subject.value}.theory`),
      examples: [t(`home.${subject.value}.left`), t(`home.${subject.value}.right`)],
      prompt: t(`home.${subject.value}.prompt`),
      options: ["a", "b", "c"].map((key) => t(`home.${subject.value}.${key}`)),
      explanation: t(`home.${subject.value}.explanation`),
    };
  });

  // One read Topic with a single Quiz. Its progress stays in this preview.
  const level = computed(() => (answer.value === sample.value.correct ? 2 : 1));
  watch(subject, () => {
    selected.value = "topic";
    answer.value = undefined;
  });
  const topics = computed<BoardTopic[]>(() =>
    Object.entries({ first: 4, second: 3, topic: level.value, fourth: 2, next: 0 }).map(
      ([id, mastery], i) => ({
        id,
        tag: indexTag("topic", i + 1),
        title: t(`home.${subject.value}.${id}`),
        level: mastery,
        lessonCount: 1,
        readCount: id === "next" ? 0 : 1,
      }),
    ),
  );
  return { subjects, subject, selected, sample, answer, level, topics, edges };
}

export type LandingSample = ReturnType<typeof useLandingSample>["sample"]["value"];
