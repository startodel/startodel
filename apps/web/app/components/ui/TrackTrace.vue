<script setup lang="ts">
import type { BoardModel } from "../../ui-types/board";

defineProps<{ trace: BoardModel["traces"][number]; flow?: boolean }>();
</script>
<template>
  <g class="s-route" :class="{ 'is-live': trace.live, 'is-lit': trace.lit }" aria-hidden="true">
    <path :d="trace.d" class="s-trace" />
    <path v-if="flow && trace.live" :d="trace.d" class="s-route__flow" />
    <circle :cx="trace.start.x + 3" :cy="trace.start.y" r="3.5" class="s-route__port" />
    <path :transform="`translate(${trace.end.x} ${trace.end.y})`" d="M-11 -5L-5 0L-11 5" />
  </g>
</template>
<style scoped>
.s-route {
  fill: none;
  stroke: var(--s-slate);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: stroke var(--s-dur-2) var(--s-ease);
}
.s-route:not(.is-live) .s-trace {
  stroke-dasharray: 4 5;
}
.s-route.is-lit {
  stroke: var(--s-deep);
  stroke-width: 2.4;
}
.s-route__port {
  fill: var(--s-raised);
}
.s-route__flow {
  stroke: var(--s-on-deep);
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
