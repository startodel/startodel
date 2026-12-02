import type { MaybeRefOrGetter } from "vue";
import type { BoardEdge, BoardTopic } from "../ui-types/board";

/**
 * The sample Track every part of the Landing shares: four Topics about Node.js streams.
 * Backpressure is already read. The Quiz demonstrates how practice raises Mastery.
 */
export function useLandingSample(applied: MaybeRefOrGetter<boolean>) {
  const { t } = useI18n();
  const indexTag = useIndexTag();
  const level = computed(() => (toValue(applied) ? 2 : 1));
  const topics = computed<BoardTopic[]>(() => [
    {
      id: "buffers",
      tag: indexTag("topic", 1),
      title: t("home.board.buffers"),
      level: 2,
      lessonCount: 1,
      readCount: 1,
    },
    {
      id: "pressure",
      tag: indexTag("topic", 2),
      title: t("home.board.pressure"),
      level: level.value,
      lessonCount: 1,
      readCount: 1,
    },
    {
      id: "encoding",
      tag: indexTag("topic", 3),
      title: t("home.board.encoding"),
      level: 0,
      lessonCount: 1,
      readCount: 0,
    },
    {
      id: "pipeline",
      tag: indexTag("topic", 4),
      title: t("home.board.pipeline"),
      level: 0,
      lessonCount: 1,
      readCount: 0,
    },
  ]);
  const edges: BoardEdge[] = [
    { from: "buffers", to: "encoding" },
    { from: "buffers", to: "pipeline" },
    { from: "pressure", to: "pipeline" },
  ];
  return { level, topics, edges };
}
