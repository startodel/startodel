<script setup lang="ts">
import type { BoardItem } from "../../ui-types/board-scene";
defineProps<{ item: BoardItem; selected?: boolean; active?: boolean }>();
defineEmits<{ select: [] }>();
</script>
<template>
  <button
    type="button"
    class="s-board-node"
    :class="['is-' + item.kind, { 'is-selected': selected, 'is-active': active }]"
    :aria-pressed="!!selected"
    :title="item.content.label"
    @click="$emit('select')"
  >
    <UiIcon v-if="item.kind === 'question'" name="help" :size="32" />
    <UiIcon v-else-if="item.kind === 'outcome'" name="check" :size="27" />
    <span class="s-board-node__copy">
      <span class="s-board-node__kind">
        <template v-if="item.content.evidence.kind === 'instruction'"
          ><UiIcon name="lesson" />{{ $t("boardScene.instruction") }}</template
        >
        <template v-else-if="item.content.evidence.kind === 'observation'"
          ><UiIcon name="code" />{{ $t("boardScene.observation") }}</template
        >
        <template v-else><UiIcon name="exercise" />{{ $t("boardScene.editorial") }}</template>
      </span>
      <strong>{{ item.content.label }}</strong>
    </span>
    <span class="s-sr">{{ item.content.explanation }}</span>
  </button>
</template>
<style scoped>
.s-board-node {
  --accent: var(--s-stone);
  --paper: var(--s-raised);
  --rule: var(--s-divider);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--s-2);
  position: relative;
  width: 100%;
  height: 100%;
  padding: var(--s-3);
  cursor: grab;
  text-align: center;
  isolation: isolate;
  color: var(--s-ink);
  border-radius: var(--s-radius-md);
  background: none;
  border: 0;
}
.s-board-node:active {
  cursor: grabbing;
}
.s-board-node::before,
.s-board-node::after {
  position: absolute;
  inset: 0;
  border: 1px solid var(--rule);
  border-radius: inherit;
  background: var(--paper);
  box-shadow: var(--s-shadow-contact);
  z-index: -1;
}
.s-board-node:not(.is-note)::before {
  content: "";
}
.s-board-node__copy {
  min-width: 0;
  display: grid;
  gap: var(--s-1);
}
.s-board-node__kind {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--s-1);
  font: 510 var(--s-text-xs)/1.4 var(--s-font-mono);
  color: var(--accent);
}
.s-board-node strong {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  font: 615 var(--s-board-title, var(--s-text-xl))/1.24 var(--s-font-read);
  letter-spacing: -0.03em;
  text-wrap: balance;
}
.s-board-node.is-question {
  --accent: var(--s-on-solid);
  --paper: var(--s-solid);
  --rule: transparent;
  color: var(--accent);
  border-radius: var(--s-radius-pill) var(--s-radius-md) var(--s-radius-md) var(--s-radius-pill);
  padding-inline-start: var(--s-5);
  text-align: start;
}
.is-question .s-board-node__kind {
  justify-content: start;
}
.s-board-node.is-source {
  --accent: var(--s-blue);
  --paper: color-mix(in srgb, var(--s-blue) 5%, var(--s-raised));
  --rule: color-mix(in srgb, var(--s-blue) 46%, var(--s-raised));
  padding-top: var(--s-6);
}
.s-board-node.is-source::before {
  top: var(--s-3);
}
.s-board-node.is-source::after {
  content: "";
  bottom: 50%;
  right: 52%;
  background: color-mix(in srgb, var(--s-blue) 20%, var(--s-raised));
  z-index: -2;
  clip-path: polygon(0 0, 72% 0, 90% 26%, 100% 100%, 0 100%);
}
.s-board-node.is-finding {
  --accent: var(--s-leaf);
  padding-top: var(--s-5);
  padding-inline-end: var(--s-5);
}
.s-board-node.is-finding::before {
  top: var(--s-2);
  right: var(--s-2);
  box-shadow:
    var(--s-shadow-contact),
    3px -3px var(--paper),
    4px -4px var(--rule),
    7px -7px var(--paper),
    8px -8px var(--rule);
}
.s-board-node.is-decision {
  --accent: var(--s-ochre);
  --rule: var(--accent);
  --paper: var(--s-warning);
  padding-inline: var(--s-6);
}
.s-board-node.is-decision::before,
.s-board-node.is-decision::after {
  clip-path: polygon(0 50%, 9% 0, 91% 0, 100% 50%, 91% 100%, 9% 100%);
  border: none;
  border-radius: 0;
}
.s-board-node.is-decision::before {
  background: var(--rule);
}
.s-board-node.is-decision::after {
  content: "";
  inset: 2px;
}
.s-board-node.is-outcome {
  --paper: var(--s-success);
  --rule: var(--s-sage);
  --accent: var(--s-sage);
  border-radius: var(--s-radius-pill);
  color: var(--accent);
  padding-inline: var(--s-5);
}
.s-board-node.is-outcome strong {
  color: var(--s-ink);
}
.s-board-node.is-note {
  --accent: var(--s-plum);
  border-radius: var(--s-radius-sm);
}
.s-board-node.is-note strong {
  font-weight: 500;
  font-style: italic;
}
.s-board-node.is-active .s-board-node__kind {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.s-board-node.is-selected,
.s-board-node:hover {
  outline: 2px solid var(--s-copper);
  outline-offset: 3px;
}
.s-board-node:focus-visible {
  outline: 3px solid var(--s-stone);
  outline-offset: 6px;
}
</style>
