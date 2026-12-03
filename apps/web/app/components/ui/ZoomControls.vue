<script setup lang="ts">
const props = defineProps<{ zoom: number; fitLabel?: string }>();
const emit = defineEmits<{ zoomOut: []; zoomIn: []; fit: [] }>();
const { t } = useI18n();
const fitText = computed(() => props.fitLabel ?? t("ui.fitView"));
</script>
<template>
  <div class="s-zoom-controls">
    <UiTooltip :text="$t('board.zoomOut')" side="top">
      <button type="button" :aria-label="$t('board.zoomOut')" @click="emit('zoomOut')">
        <UiIcon name="zoom-out" :size="14" />
      </button>
    </UiTooltip>
    <output class="s-zoom-controls__value" :aria-label="$t('board.zoom')">{{ zoom }}%</output>
    <UiTooltip :text="$t('board.zoomIn')" side="top">
      <button type="button" :aria-label="$t('board.zoomIn')" @click="emit('zoomIn')">
        <UiIcon name="zoom-in" :size="14" />
      </button>
    </UiTooltip>
    <UiTooltip :text="fitText" side="top">
      <button type="button" :aria-label="fitText" @click="emit('fit')">
        <UiIcon name="fit" :size="14" />
      </button>
    </UiTooltip>
  </div>
</template>
<style scoped>
.s-zoom-controls {
  display: flex;
  align-items: center;
  justify-self: start;
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-sm);
  background: var(--s-raised);
  box-shadow: var(--s-shadow-1);
}
.s-zoom-controls button {
  display: grid;
  place-items: center;
  width: var(--s-control-sm);
  height: var(--s-control-sm);
  color: var(--s-ink-2);
}
.s-zoom-controls button:hover {
  background: var(--s-sunken);
  color: var(--s-ink);
}
.s-zoom-controls__value {
  min-width: 2.75rem;
  text-align: center;
  font: 500 var(--s-text-2xs) / 1 var(--s-font-mono);
  font-stretch: 75%;
  font-variant-numeric: tabular-nums;
  color: var(--s-ink-3);
}
</style>
