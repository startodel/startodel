<script setup lang="ts">
import { boardScaleGeometry, boardScaleRows, type BoardScale } from "@startodel/core";

const props = defineProps<{ block: BoardScale }>();
const { locale, role } = useBoardVisualReading();
const rows = computed(() => boardScaleRows(props.block, locale.value, role));
const geometry = computed(() => boardScaleGeometry(props.block));
</script>

<template>
  <div class="s-board-scale" :class="'is-' + block.variant">
    <div class="s-board-scale__track" aria-hidden="true">
      <span
        v-for="(span, i) in geometry.spans"
        :key="i"
        class="s-board-scale__span"
        :style="{ left: span.start * 100 + '%', width: (span.end - span.start) * 100 + '%' }"
      />
      <span
        v-if="geometry.marker !== undefined"
        class="s-board-scale__pin"
        :style="{ left: geometry.marker * 100 + '%' }"
      />
    </div>
    <dl>
      <div
        v-for="(row, i) in rows"
        :key="i"
        :class="{
          'is-band': block.variant === 'range' && !!block.band && i === 2,
          'is-marker':
            block.variant === 'range' && block.marker !== undefined && i === rows.length - 1,
        }"
      >
        <dt>{{ row.label }}</dt>
        <dd>{{ row.text }}</dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
.s-board-scale {
  line-height: 1.35;
  white-space: pre-wrap;
  padding-block: var(--s-2);
}
.s-board-scale__track {
  position: relative;
  height: var(--s-4);
}
.s-board-scale__span {
  position: absolute;
  inset-block: 0;
  background: var(--part);
}
.s-board-scale dl {
  display: grid;
  gap: var(--s-2) var(--s-4);
  margin-top: var(--s-4);
}
.s-board-scale dl > div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--s-2);
}
.s-board-scale dt {
  min-width: 0;
}
.s-board-scale dd {
  flex: none;
  max-width: 55%;
  text-align: right;
  font: 560 1rem/1.4 var(--s-font-mono);
}
.is-share .s-board-scale__track {
  overflow: clip;
  border-radius: var(--s-radius-xs);
}
.is-share .s-board-scale__span:first-child,
.is-share dl > :nth-child(2) {
  --part: var(--s-copper);
}
.is-share .s-board-scale__span:nth-child(2),
.is-share dl > :nth-child(3) {
  --part: var(--s-deep);
}
.is-share .s-board-scale__span:nth-child(3),
.is-share dl > :nth-child(4) {
  --part: var(--s-blue);
}
.is-share .s-board-scale__span:nth-child(4),
.is-share dl > :nth-child(5) {
  --part: var(--s-gold);
}
.is-share .s-board-scale__span:nth-child(5),
.is-share dl > :nth-child(6) {
  --part: var(--s-leaf);
}
.is-share dl > :first-child {
  padding-bottom: var(--s-2);
  border-bottom: 1px solid var(--s-line);
  font-weight: 650;
}
.is-share dl > :first-child dd {
  font-size: var(--s-text-xl);
}
.is-share dl > :not(:first-child) dt,
.s-board-scale .is-band dt,
.s-board-scale .is-marker dt {
  display: flex;
  align-items: baseline;
  gap: var(--s-2);
}
.is-share dl > :not(:first-child) dt::before,
.s-board-scale .is-band dt::before,
.s-board-scale .is-marker dt::before {
  content: "";
  flex: none;
  width: 0.6em;
  height: 0.6em;
  background: var(--part);
  border-radius: 50%;
}
.is-range .s-board-scale__track {
  height: var(--s-2);
  margin: var(--s-2) var(--s-1) 0;
  background: var(--s-line);
}
.is-range .s-board-scale__span,
.s-board-scale .is-band dt::before {
  --part: var(--s-sage);
  border-radius: 0;
}
.s-board-scale__pin {
  position: absolute;
  top: 50%;
  translate: -50% -50%;
  width: var(--s-1);
  height: var(--s-6);
  border-radius: var(--s-radius-pill);
  background: var(--s-copper);
  box-shadow: 0 0 0 2px var(--s-raised);
}
.s-board-scale .is-marker dt::before {
  --part: var(--s-copper);
  width: var(--s-1);
  margin-inline: calc(0.3em - var(--s-1) / 2);
  height: 0.8em;
  border-radius: var(--s-radius-pill);
}
.is-range dl {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.is-range dl > :nth-child(-n + 2) {
  display: block;
}
.is-range dl > :nth-child(-n + 2) dt {
  color: var(--s-muted);
  font-size: var(--s-text-md);
}
.is-range dl > :nth-child(-n + 2) dd {
  max-width: 100%;
  text-align: inherit;
}
.is-range dl > :nth-child(2) {
  text-align: right;
}
.is-range dl > :nth-child(n + 3) {
  grid-column: 1 / -1;
}
.is-range dl > :nth-child(3) {
  margin-top: var(--s-1);
  padding-top: var(--s-3);
  border-top: 1px solid var(--s-line);
}
</style>
