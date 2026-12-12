<script setup lang="ts">
import type { Verdict } from "@startodel/core";
/** What a Practice Quiz changed: the Verdict with the score, then the Review Box, the next
 * Review and the Mastery of the Topic.
 */
defineProps<{
  verdict: Verdict;
  correct: number;
  total: number;
  /** The Review Box the Topic moved to, 0 to 4. */
  box: number;
  dueAt: string;
  mastery: number;
  /** ReviewItems in each Review Box, 0 to 4. Draws the rack with the Topic's Box marked. */
  boxes?: number[];
}>();
const formatInterval = useReviewInterval();
const displayDate = useDisplayDate();
</script>
<template>
  <section class="outcome" :class="'outcome--' + verdict" aria-live="polite">
    <div class="outcome__main">
      <p class="s-eyebrow">{{ $t("grill.verdictTitle") }}</p>
      <h2 class="outcome__title">
        <UiVerdict :verdict="verdict" size="lg" />{{
          $t("quiz.score", { correct: $n(correct), total: $n(total) })
        }}
      </h2>
    </div>
    <UiLeitnerRack v-if="boxes" :counts="boxes" :current="box" compact />
    <dl class="outcome__facts">
      <UiStat :label="$t('review.boxLabel')" :value="formatInterval(box)" />
      <UiStat :label="$t('review.nextDate')" :value="displayDate(dueAt)" />
      <UiStat :label="$t('progress.mastery')" :value="$n(mastery)" />
    </dl>
  </section>
</template>
<style scoped>
.outcome {
  container: outcome / inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-5);
  padding: var(--s-5) var(--s-6);
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-lg);
  background: var(--s-raised);
  box-shadow:
    inset 3px 0 0 var(--s-outcome-edge, var(--s-ochre)),
    var(--s-shadow-lift);
}
.outcome__main {
  display: grid;
  gap: var(--s-2);
}
.outcome__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-3);
  font: 600 var(--s-text-2xl) / 1.15 var(--s-font-read);
  letter-spacing: -0.03em;
}
.outcome--strong {
  --s-outcome-edge: var(--s-sage);
}
.outcome--weak {
  --s-outcome-edge: var(--s-oxide);
}
.outcome__facts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s-4);
  padding-top: var(--s-4);
  border-top: 1px solid var(--s-line);
}
.outcome__facts :deep(.s-stat__value) {
  font-size: var(--s-text-xl);
  line-height: 1.25;
}
@container outcome (max-width: 36rem) {
  .outcome__facts {
    grid-template-columns: 1fr;
  }
}
</style>
