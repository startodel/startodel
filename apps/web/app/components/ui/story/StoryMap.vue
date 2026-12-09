<script setup lang="ts">
import type { BoardEdge, BoardTopic } from "../../../ui-types/board";
const { t } = useI18n();
const indexTag = useIndexTag();
const topics = computed<BoardTopic[]>(() => [
  {
    id: "model",
    tag: indexTag("topic", 1),
    title: t("story.map.model"),
    level: 2,
    lessonCount: 1,
    readCount: 1,
  },
  {
    id: "plan",
    tag: indexTag("topic", 2),
    title: t("story.map.plan"),
    level: 1,
    lessonCount: 1,
    readCount: 1,
  },
  {
    id: "indexes",
    tag: indexTag("topic", 3),
    title: t("story.map.indexes"),
    level: 0,
    lessonCount: 1,
    readCount: 0,
  },
  {
    id: "report",
    tag: indexTag("topic", 4),
    title: t("story.map.report"),
    level: 0,
    lessonCount: 1,
    readCount: 0,
  },
]);
const edges: BoardEdge[] = [
  { from: "model", to: "indexes" },
  { from: "model", to: "report" },
  { from: "plan", to: "report" },
];
</script>
<template>
  <UiExhibit
    flush
    heading="h2"
    tag="01.1"
    :title="$t('story.map.title')"
    :text="$t('story.map.text')"
    :label="$t('story.authors.sample')"
  >
    <UiTrackMap :topics="topics" :edges="edges" :label="$t('story.map.title')" compact fit />
    <div class="s-story-map__legend"><UiTrackLegend :topics="topics" :edges="edges" keys /></div>
  </UiExhibit>
</template>
<style scoped>
.s-story-map__legend {
  padding: var(--s-3) var(--s-5);
  border-top: 1px solid var(--s-line);
}
</style>
