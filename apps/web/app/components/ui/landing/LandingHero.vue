<script setup lang="ts">
const props = defineProps<{ applied: boolean; error?: boolean; story?: boolean }>();
const { level, topics, edges } = useLandingSample(() => props.applied);
</script>
<template>
  <section id="home" class="s-home-hero">
    <div class="s-page s-home-hero__inner">
      <div class="s-home-hero__copy">
        <UiNotice v-if="error" tone="danger" :title="$t('login.error')" />
        <p class="s-home-hero__kicker">{{ $t("home.hero.kicker") }}</p>
        <h1 class="s-display s-home-hero__title">
          <span>{{ $t("home.hero.agent") }}</span> <span>{{ $t("home.hero.learner") }}</span>
        </h1>
        <p class="s-home-hero__lead">{{ $t("home.hero.lead") }}</p>
        <slot />
        <p v-if="!story" class="s-home-hero__entry">{{ $t("home.hero.entry") }}</p>
      </div>
      <figure
        class="s-home-hero__board"
        :class="{ 's-home-hero__board--story': story }"
        data-theme="dark"
      >
        <figcaption class="s-home-hero__plate">
          <span class="s-label">{{ $t("home.board.label") }}</span>
          <strong class="s-heading">{{ $t("home.board.title") }}</strong>
        </figcaption>
        <UiTrackMap
          class="s-grid s-home-hero__map"
          :topics="topics"
          :edges="edges"
          :label="$t('home.board.map')"
          compact
          fit
        />
        <div class="s-home-hero__foot">
          <span>{{ $t("home.board.pressure") }} <UiMastery :level="level" show="full" /></span>
          <a class="s-link" href="#lesson"
            >{{ $t("home.board.try") }} <UiIcon name="arrow-right" :size="14"
          /></a>
        </div>
      </figure>
    </div>
  </section>
</template>
<style scoped>
.s-home-hero {
  background: var(--s-surface);
}
.s-home-hero__inner {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  gap: var(--s-8);
  padding-block: clamp(var(--s-8), 6cqi, var(--s-20));
}
.s-home-hero__copy {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: start;
  gap: var(--s-5);
}
.s-home-hero__copy .s-notice {
  justify-self: stretch;
}
.s-home-hero__kicker {
  color: var(--s-copper);
  font: 600 var(--s-text-xs) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}
.s-home-hero__title {
  font-size: clamp(2.125rem, 4.4cqi, 3.25rem);
  line-height: 1.04;
}
/* One sentence to a block, so the line never breaks between the agent's part and the learner's. */
.s-home-hero__title span {
  display: block;
}
.s-home-hero__title span + span {
  color: var(--s-copper);
}
.s-home-hero__lead {
  max-width: 46ch;
  color: var(--s-ink-2);
  font-size: var(--s-text-lg);
  text-wrap: pretty;
}
.s-home-hero__entry {
  color: var(--s-ink-3);
  font-size: var(--s-text-sm);
}
.s-home-hero__board {
  display: grid;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-md);
  background: var(--s-surface);
  color: var(--s-ink);
  box-shadow: var(--s-shadow-2);
}
.s-home-hero__plate,
.s-home-hero__foot {
  padding: var(--s-4) var(--s-5);
}
.s-home-hero__plate {
  display: grid;
  gap: var(--s-1);
  border-bottom: 1px solid var(--s-line);
}
.s-home-hero__plate .s-heading {
  font-size: var(--s-text-2xl);
}
.s-home-hero__board .s-home-hero__map {
  --s-compact-topic-text: var(--s-text-sm);
  --s-map-max-scale: 1.35;
  padding-block: var(--s-4);
  background-color: var(--s-bg);
}
.s-home-hero__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-2);
  border-top: 1px solid var(--s-line);
  font-size: var(--s-text-sm);
}
.s-home-hero__foot > span,
.s-home-hero__foot a {
  display: inline-flex;
  align-items: baseline;
  gap: var(--s-2);
}
.s-home-hero__foot a {
  align-items: center;
}
@container s-main (max-width: 32rem) {
  .s-home-hero__board--story {
    margin-inline: calc(-1 * var(--s-page-gutter, var(--s-5)));
  }
  .s-home-hero__board--story .s-home-hero__map {
    --s-compact-topic-text: var(--s-text-md);
  }
  .s-home-hero__board--story :deep(.s-part--compact) {
    padding-block: 0.125rem;
  }
}
@container s-main (min-width: 58rem) {
  .s-home-hero__inner {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: var(--s-12);
  }
}
</style>
