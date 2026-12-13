<script setup lang="ts">
import { topicStates, type BoardEdge, type BoardTopic } from "../../ui-types/board";
/** The readout under a board: how many Topics are live, ready and blocked, and what the marks mean. */
const props = defineProps<{ topics: BoardTopic[]; edges: BoardEdge[]; keys?: boolean }>();
const countArgs = useCountArgs();
const count = computed(() => {
  const totals = { complete: 0, ready: 0, blocked: 0 };
  for (const state of topicStates(props.topics, props.edges).values()) totals[state]++;
  return totals;
});
</script>
<template>
  <div class="s-legend">
    <p class="s-legend__readout">
      <span>{{
        $t("board.completedOf", { ...countArgs(count.complete), total: $n(topics.length) })
      }}</span>
      <span aria-hidden="true">·</span>
      <span>{{ $t("count.ready", countArgs(count.ready)) }}</span>
      <span aria-hidden="true">·</span>
      <span>{{ $t("count.blocked", countArgs(count.blocked)) }}</span>
    </p>
    <ul v-if="keys" class="s-legend__keys" :aria-label="$t('board.legend')">
      <li><UiIcon name="check" :size="14" />{{ $t("board.mastered") }}</li>
      <li><UiIcon name="lesson" :size="14" />{{ $t("board.available") }}</li>
      <li><UiIcon name="lock" :size="14" />{{ $t("board.locked") }}</li>
    </ul>
  </div>
</template>
<style scoped>
.s-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-2) var(--s-6);
  font: 500 var(--s-text-xs) / 1.4 var(--s-font-mono);
  color: var(--s-muted);
}
.s-legend__readout {
  display: flex;
  flex-wrap: wrap;
  column-gap: var(--s-2);
}
.s-legend__keys {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-2) var(--s-5);
  list-style: none;
}
.s-legend__keys li {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
}
</style>
