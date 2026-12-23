<script setup lang="ts">
import type { BoardRoute, BoardLink } from "../../ui-types/board-scene";
const props = defineProps<{
  edge: BoardLink;
  route: BoardRoute;
  active?: boolean;
  workspace?: boolean;
  quiet?: boolean;
  startStop?: boolean;
  destination?: string;
  selected?: boolean;
}>();
defineEmits<{ select: [] }>();
const { t } = useI18n();
const label = computed(() => {
  const { content, kind: relation } = props.edge;
  const kind = {
    instruction: t("boardScene.instruction"),
    observation: t("boardScene.observation"),
    editorial: t("boardScene.editorial"),
  }[content.evidence.kind];
  const type = {
    sequence: t("boardScene.sequence"),
    parallel: t("boardScene.parallel"),
    conditional: t("boardScene.conditional"),
    repair: t("boardScene.repair"),
  }[relation];
  return [content.label, type, props.workspace ? undefined : kind, content.explanation]
    .filter(Boolean)
    .join(". ");
});
</script>
<template>
  <g
    class="s-board-edge"
    :class="[
      'is-' + edge.kind,
      {
        'is-active': active,
        'is-selected': selected,
        'is-workspace': workspace,
        'is-quiet': quiet,
        'is-example': destination === 'example',
        'is-pass': destination === 'outcome',
      },
    ]"
    role="button"
    tabindex="0"
    :aria-pressed="!!selected"
    :aria-label="label"
    @click.stop="$emit('select')"
    @keydown.enter.stop.prevent="$emit('select')"
    @keydown.space.stop.prevent="$emit('select')"
  >
    <title>{{ label }}</title>
    <path class="s-board-edge__hit" :d="route.path" :stroke-width="route.hitWidth" />
    <path class="s-board-edge__line" :d="route.path" />
    <path v-if="edge.kind === 'parallel'" class="s-board-edge__gap" :d="route.path" />
    <g
      v-if="!startStop || route.start.y !== route.end.y"
      :transform="`translate(${route.start.x} ${route.start.y})`"
    >
      <rect
        v-if="!workspace && edge.content.evidence.kind === 'instruction'"
        x="-3"
        y="-3"
        width="6"
        height="6"
        rx="1"
      />
      <path
        v-else-if="!workspace && edge.content.evidence.kind === 'observation'"
        d="M0 -4L4 0L0 4L-4 0Z"
      />
      <circle v-else r="3.5" />
    </g>
    <path
      v-if="destination !== 'example'"
      :transform="`translate(${route.end.x} ${route.end.y}) rotate(${route.angle})`"
      d="M-10 -5L-2 0L-10 5"
    />
    <text
      v-if="
        destination === 'outcome' &&
        route.start.y === route.end.y &&
        Math.abs(route.end.x - route.start.x) > Math.max(142, edge.content.label.length * 11)
      "
      text-anchor="middle"
      :x="(route.start.x + route.end.x) / 2"
      :y="route.start.y - 16"
      >{{ edge.content.label }}</text
    >
    <text
      v-else-if="
        workspace &&
        edge.kind === 'repair' &&
        edge.content.label.length <= 14 &&
        Math.abs(route.start.y - route.end.y) > 62 &&
        startStop
      "
      :x="route.start.x + 13"
      :y="route.start.y + 42"
      >{{ edge.content.label }}</text
    >
  </g>
</template>
<style scoped>
.s-board-edge {
  --weight: 1.8;
  stroke: currentColor;
  fill: none;
  color: var(--s-stone);
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2;
  cursor: pointer;
  pointer-events: stroke;
}
.s-board-edge g {
  fill: var(--s-surface);
}
.s-board-edge__hit {
  stroke: transparent;
}
.s-board-edge__line {
  stroke-width: var(--weight);
}
.s-board-edge__gap {
  stroke: var(--s-surface);
  stroke-width: 1.5;
}
.s-board-edge.is-parallel {
  color: var(--s-plum);
}
.is-parallel .s-board-edge__line {
  stroke-width: calc(var(--weight) + 3);
}
.s-board-edge.is-conditional {
  color: var(--s-blue);
}
.is-conditional .s-board-edge__line {
  stroke-dasharray: 6 7;
}
.s-board-edge.is-repair {
  color: var(--s-oxide);
}
.is-repair .s-board-edge__line {
  stroke-dasharray: 10 4 1 4;
}
.s-board-edge:is(.is-active, .is-selected, :hover) {
  color: var(--s-copper);
  --weight: 3.5;
}
/* Follow the focused path. A rectangular SVG outline can enclose nearby edges. */
.s-board-edge:focus {
  outline: none;
}
.s-board-edge:focus-visible {
  color: var(--s-stone);
  --weight: 4.5;
}
.s-board-edge:focus-visible .s-board-edge__hit {
  stroke: color-mix(in srgb, var(--s-stone) 25%, transparent);
}
@media (prefers-reduced-motion: no-preference) {
  .s-board-edge__line {
    transition: stroke-width var(--s-dur-1) var(--s-ease);
  }
}
.is-workspace {
  --weight: 2.25;
}
.is-workspace.is-quiet:not(:hover, :focus-visible, .is-selected) {
  opacity: 0.26;
}
.is-workspace.is-repair .s-board-edge__line {
  stroke-dasharray: none;
}
.is-workspace.is-example {
  color: var(--s-ochre);
}
.is-example .s-board-edge__line {
  stroke-dasharray: 0.1 7;
  stroke-width: 3;
}
.is-workspace.is-pass {
  color: var(--s-sage);
}
.s-board-edge text {
  font: 500 13px var(--s-font-mono);
  fill: currentColor;
  stroke: none;
  pointer-events: all;
}
</style>
