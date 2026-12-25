<script setup lang="ts">
import type { BoardCaption } from "../../ui-types/board-captions";
import type { Box } from "../../ui-types/board-ports";
import { parallelArrow, type BoardRoute, type BoardLink } from "../../ui-types/board-scene";
const props = defineProps<{
  edge: BoardLink;
  route: BoardRoute;
  active?: boolean;
  workspace?: boolean;
  quiet?: boolean;
  caption?: BoardCaption;
  destination?: string;
  target?: Box;
  selected?: boolean;
}>();
defineEmits<{ select: [] }>();
const { t } = useI18n();
const arrow = computed(() =>
  props.edge.kind === "parallel" && props.destination !== "example"
    ? parallelArrow(props.route, props.target)
    : undefined,
);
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
    <path class="s-board-edge__line" :d="arrow?.path ?? route.path" />
    <path
      v-if="edge.kind === 'parallel'"
      class="s-board-edge__gap"
      :d="arrow?.path ?? route.path"
    />
    <g :transform="`translate(${route.start.x} ${route.start.y})`">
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
      v-if="arrow?.depth"
      class="s-board-edge__tip"
      :transform="`translate(${arrow.tip.x} ${arrow.tip.y}) rotate(${route.angle})`"
      :d="`M0 0L-${arrow.depth} -6V6Z`"
    />
    <path
      v-else-if="!arrow && destination !== 'example'"
      :transform="`translate(${route.end.x} ${route.end.y}) rotate(${route.angle})`"
      d="M-10 -5L-2 0L-10 5"
    />
    <g
      v-if="caption"
      class="s-board-edge__caption"
      aria-hidden="true"
      :transform="`translate(${caption.x} ${caption.y})`"
    >
      <rect :width="caption.width" :height="caption.height" rx="6" />
      <text text-anchor="middle">
        <tspan
          v-for="(line, i) in caption.lines"
          :key="i"
          :x="caption.width / 2"
          :y="18 + i * 18"
          >{{ line }}</tspan
        >
      </text>
    </g>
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
.is-parallel:not(.is-example) :is(.s-board-edge__line, .s-board-edge__gap) {
  stroke-linecap: butt;
}
.s-board-edge__tip {
  fill: currentColor;
  stroke: none;
  pointer-events: none;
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
.s-board-edge .s-board-edge__caption {
  fill: var(--s-raised);
  stroke: none;
  pointer-events: all;
}
.s-board-edge text {
  font: var(--s-board-caption-font);
  fill: currentColor;
}
</style>
