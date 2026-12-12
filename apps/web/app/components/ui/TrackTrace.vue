<script setup lang="ts">
import type { BoardModel } from "../../ui-types/board";

defineProps<{ trace: BoardModel["traces"][number]; flow?: boolean }>();
</script>
<template>
  <g class="s-route" :class="{ 'is-live': trace.live, 'is-lit': trace.lit }" aria-hidden="true">
    <path :d="trace.d" class="s-trace" />
    <path v-if="flow && trace.live" :d="trace.d" class="s-route__flow" />
    <circle :cx="trace.start.x + 4" :cy="trace.start.y" r="3" class="s-route__port" />
    <path
      :transform="`translate(${trace.end.x} ${trace.end.y})`"
      d="M-9 -5L0 0L-9 5Z"
      class="s-route__arrow"
    />
  </g>
</template>
<style scoped>
.s-route {
  fill: none;
  color: var(--s-stone);
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: butt;
  stroke-linejoin: round;
  transition: color var(--s-dur-2) var(--s-ease);
}
.s-route:not(.is-live) .s-trace {
  stroke-dasharray: 4 5;
}
.s-route.is-lit {
  color: var(--s-deep);
}
.s-route__arrow {
  stroke: none;
  fill: currentColor;
}
.s-route__port {
  fill: var(--s-raised);
}
.s-route__flow {
  stroke: var(--s-surface);
  stroke-dasharray: 1 32;
  animation: s-flow 2s linear infinite;
}
@keyframes s-flow {
  to {
    stroke-dashoffset: -33;
  }
}
@media (prefers-reduced-motion: reduce) {
  .s-route__flow {
    display: none;
  }
}
</style>
