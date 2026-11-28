<script setup lang="ts">
/** When Reviews fall due: the next seven days, then the Topics in each Review Box. */
defineProps<{
  week: { label: string; date: string; count: number; today?: boolean }[];
  /** ReviewItems in each Review Box, 0 to 4. */
  boxes: number[];
  compact?: boolean;
}>();
</script>
<template>
  <section class="s-stack" style="--s-gap: var(--s-3)">
    <UiSectionHeading :title="$t('review.week')" :level="3" />
    <UiWeekStrip :days="week" />
  </section>
  <section class="s-stack" style="--s-gap: var(--s-3)">
    <UiSectionHeading :title="$t('review.scheduledBoxes')" :level="3" />
    <p class="s-muted" style="font-size: var(--s-text-sm)">
      {{ $t("review.intervalsHint") }}
    </p>
    <UiLeitnerRack :counts="boxes" :compact="compact" />
  </section>
</template>
