<script setup lang="ts">
defineProps<{ blurred?: boolean }>();
</script>
<template>
  <svg viewBox="0 0 200 94" aria-hidden="true" fill="none" stroke="currentColor">
    <path d="M4 85H192M31 89H110M12 41H42M30 31H50M22 51H49M5 53H16" stroke="var(--s-divider)" />
    <g transform="translate(103 47)">
      <circle r="35" stroke-width="4" />
      <circle r="31" />
      <g v-if="blurred" stroke-width="4" opacity=".42">
        <circle
          v-for="r in [8, 13, 18, 23, 28]"
          :key="r"
          :r="r"
          stroke-dasharray="31 4 25 9"
          style="filter: blur(1.2px)"
        />
      </g>
      <path
        v-for="n in 12"
        v-else
        :key="n"
        :transform="`rotate(${n * 15})`"
        d="M0 -31V31"
        stroke-width=".8"
      />
      <path d="M0 0L18 -43" stroke-width="5" stroke="var(--s-surface)" />
      <path d="M0 0L18 -43" stroke-width="2.5" stroke-linecap="round" />
      <circle r="5" stroke-width="2" fill="var(--s-raised)" />
      <circle r="1.5" stroke="none" fill="var(--s-copper)" />
    </g>
  </svg>
</template>
