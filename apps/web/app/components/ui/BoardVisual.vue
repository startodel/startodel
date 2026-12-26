<script setup lang="ts">
import { boardMeasureRows, type BoardVisual } from "@startodel/core";

const props = defineProps<{ block: BoardVisual; focused?: boolean }>();
const { locale } = useI18n();
const rows = computed(() => boardMeasureRows(props.block, locale.value));
</script>

<template>
  <div class="s-board-visual" :class="{ 'is-focused': focused }" :data-variant="block.variant">
    <dl v-if="block.variant === 'bars'" class="s-board-visual__bars">
      <div
        v-for="(row, index) in rows"
        :key="row.label"
        class="s-board-visual__row"
        :class="{ 'is-highest': row.fraction === 1 }"
        :style="{ '--row': index }"
      >
        <dt>{{ row.label }}</dt>
        <dd>
          <span aria-hidden="true" class="s-board-visual__track"
            ><span :style="{ width: row.fraction! * 100 + '%' }"
          /></span>
          <span>{{ row.value }} {{ row.unit }}</span>
        </dd>
      </div>
    </dl>
    <dl v-else class="s-board-visual__metrics" :class="{ 'is-pair': block.variant === 'pair' }">
      <UiStat
        v-for="row in rows"
        :key="row.label"
        :label="row.label"
        :value="row.value"
        :unit="row.unit"
      >
        <template v-if="row.context" #default>{{ row.context }}</template>
      </UiStat>
    </dl>
  </div>
</template>
<style scoped>
.s-board-visual {
  container-type: inline-size;
  min-width: 0;
  overflow-wrap: anywhere;
  text-transform: none;
}
.s-board-visual__metrics,
.s-board-visual__bars {
  display: grid;
  gap: var(--s-3);
  padding-block: var(--s-1);
}
.s-board-visual__metrics .s-stat {
  border-left: 2px solid var(--s-copper);
  gap: var(--s-1);
}
.s-board-visual__metrics :deep(.s-stat__label) {
  font: 560 var(--s-text-lg)/1.35 var(--s-font-read);
  letter-spacing: normal;
  text-transform: none;
}
.s-board-visual__metrics :deep(.s-stat__value) {
  font-size: clamp(var(--s-text-3xl), 11cqi, var(--s-text-5xl));
  color: var(--s-copper);
  line-height: 1.15;
}
.s-board-visual__metrics :deep(.s-stat__unit) {
  font-size: var(--s-text-lg);
  color: var(--s-ink);
}
.s-board-visual__metrics :deep(.s-stat__hint) {
  font-size: 1rem;
  line-height: 1.4;
}
.s-board-visual__metrics.is-pair .s-stat {
  padding: var(--s-3);
  border: 1px solid var(--s-divider);
  border-radius: var(--s-radius-sm);
  background: var(--s-surface);
}
.s-board-visual__metrics.is-pair .s-stat + .s-stat :deep(.s-stat__value) {
  color: var(--s-ink);
}
.s-board-visual__metrics.is-pair :deep(.s-stat__value) {
  font-size: clamp(var(--s-text-2xl), 7.5cqi, var(--s-text-4xl));
}
@container (min-width:20rem) {
  .s-board-visual__metrics.is-pair {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.s-board-visual__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  align-items: center;
  column-gap: var(--s-3);
  line-height: 1.35;
}
.s-board-visual__row dd {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 48%;
  gap: var(--s-2);
  align-items: center;
  text-align: right;
  font: 500 1rem/1.35 var(--s-font-mono);
}
.s-board-visual__track,
.s-board-visual__track > span {
  display: block;
  height: var(--s-2);
  border-radius: var(--s-radius-pill);
  background: var(--s-line);
}
.s-board-visual__track > span {
  background: var(--s-bar);
}
.s-board-visual__row.is-highest .s-board-visual__track > span {
  background: var(--s-copper);
}
@container (width < 22rem) {
  .s-board-visual__row {
    grid-template-columns: minmax(0, 1fr);
  }
  .s-board-visual__row dd {
    grid-template-columns: minmax(0, 1fr) 43%;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .s-board-visual.is-focused .s-stat {
    animation:
      board-settle var(--s-motion-standard) var(--s-ease) both,
      board-accent var(--s-motion-fast) var(--s-ease) both;
  }
  .s-board-visual.is-focused .s-board-visual__track > span {
    animation: board-emphasize var(--s-motion-emphasis) var(--s-ease)
      calc(var(--s-motion-stagger) * min(var(--row), 2)) both;
  }
  .s-board-visual.is-focused .s-stat + .s-stat {
    animation-delay: var(--s-motion-stagger);
  }
  :global(.s-work__detail.is-step[inert] .s-board-visual.is-focused *) {
    animation: none;
  }
}
@keyframes board-settle {
  from {
    translate: 0 calc(-1 * var(--s-motion-distance));
  }
}
@keyframes board-accent {
  from {
    border-color: var(--s-line);
  }
}
@keyframes board-emphasize {
  from {
    opacity: 0.65;
  }
}
</style>
