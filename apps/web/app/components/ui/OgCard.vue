<script setup lang="ts">
/** The 1200 by 630 Open Graph card. /design/og renders it for capture. */
withDefaults(defineProps<{ title?: string; kicker?: string; footer?: string }>(), {
  title: "Learn it down to the internals.",
  kicker: "Open source · Bring your own agent",
  footer: "startodel.com",
});
const { topics, edges } = useLandingSample(true);
</script>
<template>
  <div class="s-og s-root s-grid" data-theme="dark">
    <div class="s-og__copy">
      <UiLogo :size="44" />
      <div class="s-og__text">
        <p class="s-og__kicker">{{ kicker }}</p>
        <p class="s-og__title">{{ title }}</p>
      </div>
      <p class="s-og__footer">
        <span>{{ footer }}</span>
        <span class="s-og__scale"
          ><UiMasteryRing v-for="n in 5" :key="n" :level="n - 1" size="lg"
        /></span>
      </p>
    </div>
    <div class="s-og__board">
      <UiTrackMap
        :topics="topics"
        :edges="edges"
        :label="$t('home.board.map')"
        compact
        fit
        :flow="false"
      />
    </div>
  </div>
</template>
<style scoped>
.s-og {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 560px;
  width: 1200px;
  height: 630px;
  overflow: hidden;
  background-color: var(--s-bg);
  color: var(--s-ink);
}
.s-og__copy {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 64px 0 60px 72px;
}
.s-og__text {
  display: grid;
  gap: 22px;
}
.s-og__kicker {
  font: 500 19px / 1 var(--s-font-mono);
  color: var(--s-slate);
}
.s-og__title {
  font: 600 68px / 1.13 var(--s-font-read);
  letter-spacing: -0.045em;
  text-wrap: balance;
}
.s-og__footer {
  display: flex;
  align-items: flex-end;
  gap: 32px;
  font: 500 22px / 1 var(--s-font-mono);
  color: var(--s-muted);
}
.s-og__scale {
  display: inline-flex;
  gap: 18px;
}
.s-og__board {
  align-self: center;
  padding-right: var(--s-6);
  min-width: 0;
}
</style>
