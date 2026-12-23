<script setup lang="ts">
import type { IconName } from "../../ui-types/icons";
import type { BoardItem, BoardShape } from "../../ui-types/board-scene";
const props = defineProps<{
  item: BoardItem;
  shape?: BoardShape;
  quiet?: boolean;
  selected?: boolean;
  active?: boolean;
}>();
defineEmits<{ select: [] }>();
// An authored first line can be a short caption. Selection and step focus
// always show the complete explanation, including subsequent paragraphs.
const caption = computed(() => props.item.content.explanation.split(/\r?\n/, 1)[0]);
const symbols: Record<string, IconName> = {
  folder: "search",
  pages: "lesson",
  list: "list",
  review: "eye-off",
  assessment: "scale",
  decision: "quiz",
  outcome: "check",
  repair: "review",
  parallel: "globe",
  conditional: "exercise",
  example: "code",
  heading: "comment",
};
</script>
<template>
  <button
    type="button"
    class="s-board-node"
    :class="[
      'is-' + item.kind,
      shape && 'as-' + shape.role,
      {
        'is-selected': selected,
        'is-active': active,
        'is-stop': shape?.stop,
        'is-quiet': quiet,
        'is-workspace': shape,
      },
    ]"
    :aria-pressed="!!selected"
    :title="item.content.label"
    @click="$emit('select')"
  >
    <template v-if="shape">
      <svg
        v-if="shape.role === 'goal'"
        aria-hidden="true"
        class="s-board-node__target"
        viewBox="0 0 52 52"
      >
        <circle cx="25" cy="27" r="21" />
        <circle cx="25" cy="27" r="13" />
        <circle cx="25" cy="27" r="4" fill="currentColor" />
        <path d="M25 27L47 5H40M47 5V12" />
      </svg>
      <svg
        v-else-if="shape.role === 'plan'"
        aria-hidden="true"
        class="s-board-node__plan"
        viewBox="0 0 128 34"
      >
        <path
          d="M9 17H23C40 17 34 6 53 6H73C92 6 89 17 105 17H119M23 17C40 17 34 28 53 28H73C92 28 89 17 105 17"
        />
        <circle cx="9" cy="17" r="5" />
        <circle cx="62" cy="6" r="5" />
        <circle cx="62" cy="28" r="5" />
        <circle cx="119" cy="17" r="5" fill="currentColor" />
      </svg>
      <span
        v-else-if="shape.role === 'heading' || shape.role === 'example' || shape.caption"
        class="s-board-node__caption"
      >
        <UiIcon :name="shape.returning ? 'code' : symbols[shape.role]!" :size="18" />
        {{ shape.caption ?? caption }}
      </span>
      <span v-else-if="symbols[shape.role]" class="s-board-node__symbol">
        <UiIcon :name="symbols[shape.role]!" :size="26" />
      </span>
      <span class="s-board-node__copy">
        <strong>{{ item.content.label }}</strong>
        <span
          v-if="shape.role !== 'heading' && shape.role !== 'example'"
          class="s-board-node__sub"
          >{{ caption }}</span
        >
        <span v-else-if="shape.role === 'example'" class="s-board-node__action"
          >{{ $t("boards.details") }} <UiIcon name="arrow-right"
        /></span>
      </span>
    </template>
    <template v-else>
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
    </template>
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
.s-board-node:not(.is-note, .is-workspace)::before,
.is-workspace:is(.as-goal, .as-plan, .as-folder, .as-pages)::before {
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
.s-board-node.is-question:not(.is-workspace) {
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
.s-board-node.is-source:not(.is-workspace) {
  --accent: var(--s-blue);
  --paper: color-mix(in srgb, var(--s-blue) 5%, var(--s-raised));
  --rule: color-mix(in srgb, var(--s-blue) 46%, var(--s-raised));
  padding-top: var(--s-6);
}
.s-board-node.is-source:not(.is-workspace)::before {
  top: var(--s-3);
}
.s-board-node.is-source:not(.is-workspace)::after {
  content: "";
  bottom: 50%;
  right: 52%;
  background: color-mix(in srgb, var(--s-blue) 20%, var(--s-raised));
  z-index: -2;
  clip-path: polygon(0 0, 72% 0, 90% 26%, 100% 100%, 0 100%);
}
.s-board-node.is-finding:not(.is-workspace) {
  --accent: var(--s-leaf);
  padding-top: var(--s-5);
  padding-inline-end: var(--s-5);
}
.s-board-node.is-finding:not(.is-workspace)::before {
  top: var(--s-2);
  right: var(--s-2);
  box-shadow:
    var(--s-shadow-contact),
    3px -3px var(--paper),
    4px -4px var(--rule),
    7px -7px var(--paper),
    8px -8px var(--rule);
}
.s-board-node.is-decision:not(.is-workspace) {
  --accent: var(--s-ochre);
  --rule: var(--accent);
  --paper: var(--s-warning);
  padding-inline: var(--s-6);
}
.s-board-node.is-decision:not(.is-workspace)::before,
.s-board-node.is-decision:not(.is-workspace)::after {
  clip-path: polygon(0 50%, 9% 0, 91% 0, 100% 50%, 91% 100%, 9% 100%);
  border: none;
  border-radius: 0;
}
.s-board-node.is-decision:not(.is-workspace)::before {
  background: var(--rule);
}
.s-board-node.is-decision:not(.is-workspace)::after {
  content: "";
  inset: 2px;
}
.s-board-node.is-outcome:not(.is-workspace) {
  --paper: var(--s-success);
  --rule: var(--s-sage);
  --accent: var(--s-sage);
  border-radius: var(--s-radius-pill);
  color: var(--accent);
  padding-inline: var(--s-5);
}
.s-board-node.is-outcome:not(.is-workspace) strong {
  color: var(--s-ink);
}
.s-board-node.is-note:not(.is-workspace) {
  --accent: var(--s-plum);
  border-radius: var(--s-radius-sm);
}
.s-board-node.is-note:not(.is-workspace) strong {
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
.is-workspace {
  --s-board-title: 25px;
  flex-direction: column;
  gap: 6px;
  padding: 0;
}
.is-quiet:not(:focus-visible, :hover, .is-selected) {
  opacity: 0.6;
}
.is-workspace strong {
  font-weight: 635;
  line-height: 1.25;
  letter-spacing: -0.033em;
}
.is-workspace .s-board-node__copy {
  gap: 5px;
}
.s-board-node__sub {
  color: var(--s-muted);
  font: 430 17px/1.4 var(--s-font-read);
  letter-spacing: -0.018em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.is-workspace .s-board-node__copy {
  max-width: 100%;
  grid-template-columns: minmax(0, 1fr);
}
.s-board-node__caption,
.s-board-node__action {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--accent);
  font: 520 12px/1.4 var(--s-font-mono);
  letter-spacing: 0.024em;
  max-width: 100%;
  max-height: 2.8em;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.as-heading,
.as-example,
.as-note {
  --accent: var(--s-copper);
  text-align: left;
  align-items: flex-start;
  gap: 10px;
}
.as-heading {
  --s-board-title: 41px;
  justify-content: flex-start;
  border-radius: 0;
}
.as-heading .s-board-node__caption {
  font-size: 13px;
}
.as-heading strong {
  font-weight: 620;
  letter-spacing: -0.039em;
  -webkit-line-clamp: 1;
}
.as-example,
.as-note {
  --s-board-title: 23px;
  padding-left: 12px;
}
.as-example strong,
.as-note strong {
  font-weight: 550;
  font-style: italic;
  line-height: 1.35;
  letter-spacing: -0.026em;
}
.as-example strong {
  -webkit-line-clamp: 3;
}
.as-example {
  padding-top: 6px;
  gap: 6px;
}
.s-board-node__caption {
  flex-shrink: 0;
}
.as-example .s-board-node__copy {
  gap: 0;
}
@media (width <= 44rem) {
  .as-heading {
    width: min(100%, 100vw);
    --s-board-title: 28px;
  }
  .as-heading strong {
    -webkit-line-clamp: 2;
  }
}
.s-board-node__action {
  color: var(--s-stone);
  font-weight: 485;
  font-size: 13px;
  margin-top: 5px;
}
.as-note .s-board-node__sub {
  white-space: normal;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}
.as-goal,
.as-repair {
  flex-direction: row;
  gap: 14px;
  text-align: left;
}
.as-goal {
  --paper: var(--s-solid);
  --rule: transparent;
  border-radius: 64px 18px 18px 64px;
  color: var(--s-on-solid);
  padding: 0 12px 0 22px;
}
.as-goal::before {
  box-shadow: var(--s-shadow-lift);
}
.as-goal .s-board-node__sub {
  color: inherit;
  font-size: 16px;
}
.s-board-node__target,
.s-board-node__plan {
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.s-board-node__target {
  width: 47px;
  height: 47px;
  color: light-dark(var(--s-mastery-2), var(--s-on-mastery-2));
  stroke-width: 2.4;
}
.s-board-node__plan {
  width: 112px;
  color: var(--s-copper);
  stroke-width: 2.1;
  fill: var(--s-raised);
}
.s-board-node__symbol {
  color: var(--accent);
  display: grid;
  place-items: center;
  flex: none;
}
.as-folder,
.as-conditional {
  --accent: var(--s-blue);
}
.as-parallel {
  --accent: var(--s-plum);
}
.as-folder {
  --paper: color-mix(in srgb, var(--accent) 5%, var(--s-raised));
  --rule: color-mix(in srgb, var(--accent) 46%, var(--s-raised));
  padding-top: 18px;
}
.as-folder::before {
  top: 22px;
}
.as-folder::after {
  content: "";
  z-index: -2;
  bottom: 50%;
  background: color-mix(in srgb, var(--accent) 19%, var(--s-raised));
  clip-path: polygon(0 0, 36% 0, 45% 28%, 100% 28%, 100% 100%, 0 100%);
}
.as-pages,
.as-assessment,
.as-review {
  --accent: var(--s-leaf);
}
.as-pages::before {
  box-shadow:
    var(--s-shadow-contact),
    5px -5px var(--paper),
    6px -6px var(--rule),
    11px -11px var(--paper),
    12px -12px var(--rule);
}
.is-stop {
  justify-content: flex-start;
  gap: 13px;
  --s-board-title: 24px;
}
.is-stop .s-board-node__symbol {
  width: 60px;
  height: 60px;
  background: var(--s-surface);
  border: 2.5px solid var(--accent);
  border-radius: 50%;
}
.as-decision {
  --accent: var(--s-ochre);
}
.as-decision .s-board-node__symbol {
  position: relative;
  width: 88px;
  border: 0;
  border-radius: 0;
  clip-path: polygon(0 50%, 18% 0, 82% 0, 100% 50%, 82% 100%, 18% 100%);
  background: var(--accent);
}
.as-decision .s-board-node__symbol::before {
  content: "";
  position: absolute;
  inset: 2.6px 3px;
  clip-path: inherit;
  background: var(--s-warning);
}
.as-decision .s-icon {
  z-index: 1;
}
.as-outcome {
  --accent: var(--s-sage);
}
.as-outcome .s-board-node__symbol {
  color: var(--s-success);
  background: var(--accent);
}
.as-outcome strong {
  color: var(--accent);
  font-weight: 695;
}
.as-repair {
  --accent: var(--s-oxide);
}
.as-repair strong {
  color: var(--accent);
}
.as-repair .s-board-node__symbol {
  width: 49px;
  height: 49px;
  border-radius: 50%;
  background: var(--s-error);
}
.is-workspace:is(.is-stop, .is-note):is(:hover, .is-selected) {
  outline: 0;
}
.is-workspace:is(.is-stop, .is-note):is(:hover, .is-selected) strong {
  color: var(--s-copper);
  text-decoration: underline;
  text-underline-offset: 6px;
}
</style>
