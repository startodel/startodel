<script setup lang="ts">
import type { IconName } from "../../ui-types/icons";
/**
 * A 1920×1080 capture plate: the pitch, the current goal and the roadmap.
 * It forces the dark theme so a stream stays readable whatever the browser prefers.
 * Each column has its own mark and its own word.
 */
const { t } = useI18n();
const columns = computed(() => [
  {
    id: "done",
    variant: "raised" as const,
    icon: "check" as IconName,
    label: t("overlay.done"),
    items: [t("overlay.doneMcp"), t("overlay.doneBlocks"), t("overlay.doneEmail")],
  },
  {
    id: "now",
    variant: "live" as const,
    icon: "pad-on" as IconName,
    label: t("overlay.now"),
    items: [t("overlay.nowEditor"), t("overlay.nowFeedback"), t("overlay.nowSpec")],
  },
  {
    id: "next",
    variant: "outline" as const,
    icon: "arrow-right" as IconName,
    label: t("overlay.next"),
    items: [t("overlay.nextGated"), t("overlay.nextAnalytics")],
  },
]);
</script>
<template>
  <section class="s-overlay s-grid" data-theme="dark" :aria-label="$t('overlay.title')">
    <header class="s-overlay__bar">
      <UiLogo :size="40" />
    </header>
    <div class="s-overlay__lead">
      <h1 class="s-display s-overlay__pitch">{{ $t("overlay.pitch") }}</h1>
      <p class="s-overlay__summary">{{ $t("overlay.summary") }}</p>
    </div>
    <div class="s-overlay__goal">
      <p class="s-overlay__kicker">
        <span class="s-overlay__mark s-overlay__mark--goal" aria-hidden="true"
          ><UiIcon name="goal" :size="26" /></span
        >{{ $t("overlay.goalLabel") }}
      </p>
      <p class="s-overlay__goal-text">{{ $t("overlay.goal") }}</p>
    </div>
    <div class="s-overlay__columns">
      <UiCard
        v-for="column in columns"
        :key="column.id"
        class="s-overlay__column"
        :variant="column.variant"
        padding="lg"
      >
        <h2 class="s-overlay__heading">
          <span class="s-overlay__mark" :class="'s-overlay__mark--' + column.id" aria-hidden="true"
            ><UiIcon :name="column.icon" :size="22" /></span
          >{{ column.label }}
        </h2>
        <ul class="s-overlay__items">
          <li v-for="item in column.items" :key="item">{{ item }}</li>
        </ul>
      </UiCard>
    </div>
  </section>
</template>
<style scoped>
.s-overlay {
  container: s-overlay / inline-size;
  box-sizing: border-box;
  display: grid;
  grid-template-rows: auto auto auto minmax(0, 1fr);
  gap: clamp(1.25rem, 2.2cqi, 2.25rem);
  height: 100dvh;
  min-height: 100dvh;
  overflow: auto;
  padding: clamp(1.75rem, 2.6cqi, 3.25rem) clamp(1.5rem, 3.2cqi, 4rem);
  background: var(--s-bg);
  color: var(--s-ink);
  color-scheme: dark;
}
.s-overlay__bar {
  display: flex;
  align-items: center;
}
.s-overlay__lead {
  display: grid;
  gap: clamp(0.75rem, 1.2cqi, 1.25rem);
}
.s-overlay__pitch {
  max-width: 22em;
  font-size: clamp(2.35rem, 3.3cqi, 4rem);
}
.s-overlay__summary {
  max-width: 52rem;
  color: var(--s-ink-2);
  font-size: clamp(1.15rem, 1.25cqi, 1.5rem);
  line-height: 1.35;
  text-wrap: pretty;
}
.s-overlay__goal {
  display: grid;
  gap: var(--s-3);
  max-width: 52em;
  padding-top: clamp(0.5rem, 1cqi, 1rem);
  border-top: 2px solid var(--s-copper-fill);
}
.s-overlay__kicker,
.s-overlay__heading {
  display: flex;
  align-items: center;
  gap: var(--s-3);
  margin: 0;
  color: var(--s-ink);
  font-family: var(--s-font-mono);
  font-stretch: 75%;
  font-weight: 600;
  font-size: clamp(1.15rem, 1.35cqi, 1.5rem);
  letter-spacing: 0.06em;
  line-height: 1;
  text-transform: uppercase;
}
.s-overlay__goal-text {
  font-size: clamp(1.55rem, 2.15cqi, 2.35rem);
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.02em;
  text-wrap: balance;
}
.s-overlay__columns {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: clamp(1rem, 1.6cqi, 1.75rem);
  align-items: stretch;
}
.s-overlay .s-overlay__column {
  --_pad: clamp(1.25rem, 1.6cqi, 2rem);
}
.s-overlay__heading {
  margin-bottom: clamp(1rem, 1.4cqi, 1.5rem);
}
.s-overlay__items {
  display: grid;
  gap: clamp(0.85rem, 1.1cqi, 1.35rem);
}
.s-overlay__items li {
  font-size: clamp(1.35rem, 1.7cqi, 1.9rem);
  font-weight: 600;
  line-height: 1.25;
  text-wrap: pretty;
}
.s-overlay__mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border: 2px solid var(--s-line-strong);
  border-radius: var(--s-radius-sm);
  color: var(--s-ink-2);
}
.s-overlay__mark--done {
  border-radius: 50%;
  border-color: var(--s-verdigris);
  color: var(--s-verdigris);
}
.s-overlay__mark--now {
  border-radius: var(--s-radius-xs);
  border-color: var(--s-copper-fill);
  background: var(--s-copper-fill);
  color: var(--s-on-copper);
}
.s-overlay__mark--next {
  border-style: dashed;
  border-radius: 50%;
  color: var(--s-ink);
}
.s-overlay__mark--goal {
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--s-copper);
}
@container s-overlay (max-width: 52rem) {
  .s-overlay__columns {
    grid-template-columns: 1fr;
  }
}
</style>
