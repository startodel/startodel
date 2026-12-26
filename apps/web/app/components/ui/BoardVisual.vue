<script setup lang="ts">
import { boardCompareRows, boardGrid, boardMeasureRows, type BoardVisual } from "@startodel/core";

const props = defineProps<{ block: BoardVisual; focused?: boolean }>();
const { locale, role } = useBoardVisualReading();
const comparison = computed(() =>
  props.block.type === "compare" ? boardCompareRows(props.block, role) : [],
);
const grid = computed(() =>
  props.block.type === "tabular" && props.block.variant !== "key-value"
    ? boardGrid(props.block, locale.value)
    : null,
);
const rows = computed(() => boardMeasureRows(props.block, locale.value));
</script>

<template>
  <div class="s-board-visual" :class="{ 'is-focused': focused }" :data-variant="block.variant">
    <UiBoardScale v-if="block.variant === 'share' || block.variant === 'range'" :block="block" />
    <dl
      v-else-if="block.variant === 'callout'"
      class="s-board-visual__callout"
      :class="{ 'is-caution': block.intent === 'caution' }"
    >
      <dt class="s-eyebrow">
        <UiIcon :name="block.intent === 'caution' ? 'alert' : 'info'" />{{
          role(block.intent ?? "takeaway")
        }}
      </dt>
      <dd>{{ block.text }}</dd>
    </dl>
    <dl v-else-if="block.variant === 'checklist'" class="s-board-visual__conditions">
      <div v-for="item in block.items" :key="item.label" :data-status="item.status">
        <dt>{{ item.label }}</dt>
        <dd>
          <UiIcon
            :name="item.status === 'met' ? 'check' : item.status === 'unmet' ? 'x' : 'help'"
          />{{ role(item.status) }}
        </dd>
      </div>
    </dl>
    <UiBoardDiagram
      v-else-if="block.type === 'sequence' || block.type === 'relation'"
      :block="block"
    />
    <dl
      v-else-if="block.type === 'compare'"
      class="s-board-visual__compare"
      :class="'is-' + block.variant"
    >
      <div v-for="(item, i) in comparison" :key="item.label" :style="{ '--row': i }">
        <dt :class="{ 's-eyebrow': block.variant === 'tradeoff' }">
          <UiIcon
            v-if="block.variant === 'before-after' && i === 1"
            name="arrow-right"
            :size="18"
          />
          <span>{{ item.label }}</span>
        </dt>
        <dd>{{ item.text }}</dd>
      </div>
    </dl>
    <dl v-else-if="block.variant === 'key-value'" class="s-board-visual__keys">
      <div v-for="item in block.items" :key="item.label">
        <dt>{{ item.label }}</dt>
        <dd>{{ item.text }}</dd>
      </div>
    </dl>
    <!-- UiTable is an interactive, keyboard-focusable scroll region. Keep this static paper in the arrow sequence. -->
    <table
      v-else-if="block.type === 'tabular' && grid"
      class="s-board-visual__grid"
      :class="{ 'is-matrix': block.variant === 'matrix' }"
    >
      <thead>
        <tr>
          <th scope="col">{{ block.heading }}</th>
          <th
            v-for="col in grid.columns"
            :key="col.label"
            scope="col"
            :class="{ 'is-number': col.numeric }"
          >
            {{ col.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in grid.rows" :key="row.label">
          <th scope="row">{{ row.label }}</th>
          <td
            v-for="(cell, i) in row.cells"
            :key="i"
            :class="{ 'is-number': grid.columns[i]?.numeric }"
            :data-tone="cell.tone"
          >
            {{ cell.text }}
          </td>
        </tr>
      </tbody>
    </table>
    <dl v-else-if="block.variant === 'bars'" class="s-board-visual__bars">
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
.s-board-visual__compare,
.s-board-visual__keys,
.s-board-visual__grid {
  white-space: pre-wrap;
}
.s-board-visual__compare {
  display: grid;
  gap: var(--s-3);
  line-height: 1.4;
}
.s-board-visual__compare > div {
  min-width: 0;
  padding: var(--s-3);
  border-radius: var(--s-radius-sm);
  background: var(--s-surface);
  border: 1px solid var(--s-divider);
}
.s-board-visual__compare dt {
  font-weight: 650;
  margin-bottom: var(--s-1);
}
.s-board-visual__compare.is-before-after > div:last-child {
  background: var(--s-selected);
  border-color: var(--s-copper);
}
.s-board-visual__compare.is-before-after dt:has(.s-icon) {
  display: flex;
  gap: var(--s-2);
  align-items: center;
  color: var(--s-copper);
}
.s-board-visual__compare.is-tradeoff dt {
  color: var(--s-sage);
}
.s-board-visual__compare.is-tradeoff > div + div dt {
  color: var(--s-ochre);
}
@container (width < 22rem) {
  .s-board-visual__compare.is-before-after .s-icon {
    rotate: 90deg;
  }
}
@container (min-width:22rem) {
  .s-board-visual__compare:has(> div:nth-child(2):last-child) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container (min-width:26rem) {
  .s-board-visual__compare.is-options:has(> div:nth-child(3)) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.s-board-visual__keys > div {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.65fr);
  gap: var(--s-2);
  padding-block: var(--s-2);
  line-height: 1.4;
}
.s-board-visual__keys > div + div {
  border-top: 1px solid var(--s-line);
}
.s-board-visual__keys dt {
  color: var(--s-muted);
}
.s-board-visual__keys dd {
  font: 500 1rem/1.45 var(--s-font-mono);
}
/* Override scrolling prose tables even in the compact measuring copy. */
.s-root .s-board-visual table.s-board-visual__grid {
  display: table;
  width: 100%;
  table-layout: fixed;
  overflow: visible;
  font-size: inherit;
  line-height: 1.35;
}
.s-root .s-board-visual__grid :is(th, td) {
  padding: var(--s-2) clamp(var(--s-1), 1.5cqi, var(--s-3));
  border-color: var(--s-line);
  vertical-align: middle;
}
.s-root .s-board-visual__grid thead th {
  font: 550 0.875rem/1.4 var(--s-font-mono);
  color: var(--s-muted);
  background: var(--s-surface);
}
.s-root .s-board-visual__grid .is-number {
  font-family: var(--s-font-mono);
  text-align: right;
}
.s-root .s-board-visual table.s-board-visual__grid.is-matrix {
  border-collapse: separate;
  border-spacing: var(--s-1);
}
.s-root .s-board-visual__grid.is-matrix :is(th, td) {
  border: 0;
  background: none;
}
.s-root .s-board-visual__grid.is-matrix :is(td, th + th) {
  text-align: center;
}
.s-root .s-board-visual__grid.is-matrix td {
  border-radius: var(--s-radius-sm);
  background: var(--s-surface);
}
.s-board-visual__grid.is-matrix td[data-tone="positive"] {
  color: var(--s-sage);
  background: var(--s-success);
}
.s-board-visual__grid.is-matrix td[data-tone="caution"] {
  color: var(--s-ochre);
  background: var(--s-warning);
}
.s-board-visual__callout {
  padding: var(--s-4);
  background: var(--s-selected);
  border-left: 3px solid var(--s-copper);
  border-radius: 0 var(--s-radius-sm) var(--s-radius-sm) 0;
}
.s-board-visual__callout.is-caution {
  background: var(--s-warning);
  border-color: var(--s-ochre);
}
.s-board-visual__callout dt,
.s-board-visual__conditions dd {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
.s-board-visual__callout dt {
  color: var(--s-copper);
}
.s-board-visual__callout.is-caution dt {
  color: var(--s-ochre);
}
.s-board-visual__callout dd {
  margin-top: var(--s-2);
  font-size: clamp(var(--s-text-lg), 5cqi, var(--s-text-2xl));
  font-weight: 620;
  line-height: 1.35;
  white-space: pre-wrap;
}
.s-board-visual__conditions > div {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--s-3);
  padding-block: var(--s-2);
  line-height: 1.35;
}
.s-board-visual__conditions > div + div {
  border-top: 1px solid var(--s-line);
}
.s-board-visual__conditions dt {
  white-space: pre-wrap;
  min-width: 0;
}
.s-board-visual__conditions dd {
  flex: none;
  font: 560 var(--s-text-md)/1.4 var(--s-font-mono);
  color: var(--s-muted);
}
.s-board-visual__conditions [data-status="met"] dd {
  color: var(--s-sage);
}
.s-board-visual__conditions [data-status="unmet"] dd {
  color: var(--s-oxide);
}
@media (prefers-reduced-motion: no-preference) {
  .s-board-visual.is-focused :deep(.s-board-scale__track) {
    animation: board-emphasize var(--s-motion-emphasis) var(--s-ease) both;
  }
  .s-board-visual.is-focused .s-board-visual__callout {
    animation: board-accent var(--s-motion-standard) var(--s-ease) both;
  }
  .s-board-visual.is-focused .s-board-visual__conditions,
  .s-board-visual.is-focused :deep(.s-board-diagram__copy),
  .s-board-visual.is-focused .s-board-visual__compare > div,
  .s-board-visual.is-focused .s-board-visual__grid,
  .s-board-visual.is-focused .s-board-visual__keys {
    animation: board-settle var(--s-motion-standard) var(--s-ease) both;
  }
  .s-board-visual.is-focused :deep(.s-board-diagram__copy),
  .s-board-visual.is-focused .s-board-visual__compare > div {
    animation-delay: calc(var(--s-motion-stagger) * min(var(--row), 2));
  }
  .s-board-visual.is-focused :deep(.s-board-diagram__wire) {
    animation: board-emphasize var(--s-motion-standard) var(--s-ease) both;
  }
  .s-board-visual.is-focused :deep(.s-board-diagram__group) {
    animation: board-accent var(--s-motion-standard) var(--s-ease) both;
  }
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
