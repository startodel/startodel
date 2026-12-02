<script setup lang="ts">
const props = defineProps<{ tag: string; applied: boolean }>();
const { topics, edges } = useLandingSample(() => props.applied);
</script>
<template>
  <UiExhibit
    id="graph"
    flush
    :tag="tag"
    :live="applied"
    :title="$t('home.graph.title')"
    :text="$t('home.graph.text')"
    :status="applied ? $t('home.board.openMap') : $t('home.board.map')"
    :label="$t('home.board.label') + ' · ' + $t('home.board.title')"
  >
    <UiTrackMap
      class="s-grid s-home-graph__map"
      :topics="topics"
      :edges="edges"
      :label="applied ? $t('home.board.openMap') : $t('home.board.map')"
      compact
      fit
    />
    <div class="s-home-graph__legend"><UiTrackLegend :topics="topics" :edges="edges" keys /></div>
  </UiExhibit>
</template>
<style scoped>
.s-home-graph__legend {
  padding: var(--s-3) var(--s-5);
  border-top: 1px solid var(--s-line);
}
.s-exhibit .s-home-graph__map {
  --s-compact-topic-text: var(--s-text-sm);
  --s-map-max-scale: 1.25;
  padding-block: var(--s-5);
  background-color: var(--s-bg);
}
</style>
