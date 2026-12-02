<script setup lang="ts">
const props = defineProps<{ applied: boolean; error?: boolean }>();
const { t } = useI18n();
const indexTag = useIndexTag();
const topics = computed(() => [
  { id: "buffers", tag: indexTag("topic", 1), title: t("home.board.buffers"), level: 2 },
  {
    id: "pressure",
    tag: indexTag("topic", 2),
    title: t("home.board.pressure"),
    level: props.applied ? 2 : 1,
  },
  { id: "encoding", tag: indexTag("topic", 3), title: t("home.board.encoding"), level: 0 },
  { id: "pipeline", tag: indexTag("topic", 4), title: t("home.board.pipeline"), level: 0 },
]);
const edges = [
  { from: "buffers", to: "encoding" },
  { from: "buffers", to: "pipeline" },
  { from: "pressure", to: "pipeline" },
];
</script>
<template>
  <section id="home" class="s-home-hero">
    <div class="s-page s-home-hero__inner">
      <div class="s-home-hero__copy">
        <UiNotice v-if="error" tone="danger" :title="$t('login.error')" />
        <h1 class="s-display">{{ $t("home.hero.heading") }}</h1>
        <p>{{ $t("home.hero.entry") }}</p>
        <slot />
      </div>
      <figure class="s-home-board" data-theme="dark">
        <figcaption class="s-home-board__plate">
          <span class="s-label">{{ $t("home.board.label") }}</span>
          <strong class="s-heading">{{ $t("home.board.title") }}</strong>
        </figcaption>
        <UiTrackMap
          class="s-grid s-home-board__map"
          :topics="topics"
          :edges="edges"
          :label="applied ? $t('home.board.openMap') : $t('home.board.map')"
          compact
          fit
        />
        <div class="s-home-board__foot">
          <span
            >{{ $t("home.board.pressure") }} <UiMastery :level="applied ? 2 : 1" show="full"
          /></span>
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
  border-bottom: 1px solid var(--s-line-strong);
  background: var(--s-surface);
}
.s-home-hero__inner {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-8);
  align-items: center;
  padding-block: clamp(var(--s-10), 7cqi, var(--s-24));
}
.s-home-hero__copy {
  display: grid;
  gap: var(--s-5);
  justify-items: start;
}
.s-home-hero__copy h1 {
  font-size: clamp(2.5rem, 5cqi, 3.9rem);
  line-height: 1.03;
}
.s-home-hero__copy p {
  max-width: 38ch;
  font-size: var(--s-text-lg);
  color: var(--s-ink-2);
}
.s-home-hero__copy :deep(.s-home-actions) {
  margin-top: var(--s-2);
}
.s-home-board {
  display: grid;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-md);
  color: var(--s-ink);
  background: var(--s-surface);
  box-shadow: var(--s-shadow-2);
}
.s-home-board__plate,
.s-home-board__foot {
  padding: var(--s-4) var(--s-5);
}
.s-home-board__plate {
  display: grid;
  gap: var(--s-1);
  border-bottom: 1px solid var(--s-line);
}
.s-home-board__plate strong {
  font-size: var(--s-text-2xl);
}
.s-home-board .s-home-board__map {
  --s-compact-topic-text: var(--s-text-sm);
  --s-map-max-scale: 1.35;
  background-color: var(--s-bg);
  padding-block: var(--s-4);
}
.s-home-board__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-2);
  border-top: 1px solid var(--s-line);
  font-size: var(--s-text-sm);
}
.s-home-board__foot > span,
.s-home-board__foot a {
  display: inline-flex;
  gap: var(--s-2);
  align-items: baseline;
}
.s-home-board__foot a {
  align-items: center;
}
@container s-main (min-width: 55rem) {
  .s-home-hero__inner {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
    gap: var(--s-12);
  }
}
</style>
