<script setup lang="ts">
import { topicStates } from "../../../ui-types/board";
const props = defineProps<{ applied: boolean; error?: boolean; entry?: string }>();
const { topics, edges } = useLandingSample(() => props.applied);
const { t } = useI18n();
const { topicWord } = useStateWords();
const selected = ref<string | undefined>("pressure");
const view = ref<"board" | "list">("board");
const views = computed(
  () =>
    [
      { id: "board", label: t("board.viewBoard"), icon: "track" },
      { id: "list", label: t("board.viewList"), icon: "list" },
    ] as const,
);
const active = computed(() => topics.value.find((topic) => topic.id === selected.value));
const states = computed(() => topicStates(topics.value, edges));
const complete = computed(
  () => [...states.value.values()].filter((state) => state === "complete").length,
);
</script>
<template>
  <section id="home" class="s-home-hero">
    <div class="s-page s-home-hero__inner">
      <div class="s-home-hero__copy">
        <UiNotice v-if="error" tone="danger" :title="$t('login.error')" />
        <p class="s-eyebrow">{{ $t("home.hero.kicker") }}</p>
        <h1 class="s-display s-home-hero__title">
          <span>{{ $t("home.hero.agent") }}</span> <span>{{ $t("home.hero.learner") }}</span>
        </h1>
        <p class="s-home-hero__lead">{{ $t("home.hero.lead") }}</p>
        <slot />
        <p v-if="entry" class="s-home-hero__entry">{{ entry }}</p>
      </div>
      <figure class="s-home-hero__board">
        <figcaption class="s-home-hero__plate">
          <strong><UiIcon name="track" :size="20" />{{ $t("home.board.title") }}</strong>
          <UiProgress
            :value="complete"
            :max="topics.length"
            :label="$t('home.board.map')"
            segmented
            show-value
          />
          <UiSegmented v-model="view" :options="views" :label="$t('board.view')" size="sm" />
        </figcaption>
        <div class="s-home-hero__field s-grid">
          <UiTrackMap
            v-if="view === 'board'"
            v-model:selected="selected"
            :topics="topics"
            :edges="edges"
            :label="$t('home.board.map')"
            :scroll-hint="$t('home.board.pan')"
            interactive
            compact
          />
          <UiTrackList
            v-else
            v-model:selected="selected"
            :topics="topics"
            :edges="edges"
            :label="$t('track.order')"
          />
          <aside class="s-home-hero__inspect" aria-live="polite">
            <template v-if="active">
              <div class="s-cluster">
                <span class="s-label">{{ active.tag }}</span>
                <UiBadge
                  tone="stone"
                  :icon="states.get(active.id) === 'complete' ? 'check' : 'lesson'"
                  >{{ topicWord(states.get(active.id)!) }}</UiBadge
                >
              </div>
              <strong class="s-subtitle">{{ active.title }}</strong>
              <p>{{ active.summary }}</p>
              <div class="s-home-hero__level">
                <span class="s-eyebrow">{{ $t("progress.mastery") }}</span>
                <UiMasteryRing :level="active.level" size="lg" named />
              </div>
            </template>
            <template v-else>
              <strong class="s-subtitle">{{ $t("home.board.label") }}</strong>
              <p>{{ $t("home.board.map") }}</p>
              <p>{{ $t("track.select") }}</p>
            </template>
            <a href="#lesson">{{ $t("home.board.try") }} <UiIcon name="arrow-right" /></a>
          </aside>
        </div>
      </figure>
    </div>
  </section>
</template>
<style scoped>
.s-home-hero {
  background: var(--s-bg);
}
.s-home-hero__inner {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  gap: var(--s-8);
  padding-block: clamp(var(--s-8), 3.5cqi, var(--s-12));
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
.s-home-hero__title {
  font-size: clamp(2.125rem, 3.75cqi, var(--s-text-5xl));
}
.s-home-hero__title span {
  display: block;
}
.s-home-hero__title span + span {
  font-weight: 480;
  font-style: italic;
}
.s-home-hero__lead {
  max-width: 46ch;
  color: var(--s-muted);
  font-size: var(--s-read-size);
  line-height: 1.65;
  text-wrap: pretty;
}
.s-home-hero__entry {
  color: var(--s-muted);
  font-size: var(--s-text-sm);
}
.s-home-hero__board {
  container: preview / inline-size;
  min-width: 0;
  overflow: hidden;
  border: 1px solid transparent;
  border-radius: var(--s-radius-lg);
  background: var(--s-raised);
  box-shadow: var(--s-shadow-float);
}
.s-home-hero__plate,
.s-home-hero__plate strong {
  display: flex;
  align-items: center;
  gap: var(--s-3);
}
.s-home-hero__plate {
  flex-wrap: wrap;
  padding: var(--s-3) var(--s-4);
  border-bottom: 1px solid var(--s-line);
  justify-content: space-between;
}
.s-home-hero__plate strong {
  font-size: var(--s-text-xl);
}
.s-home-hero__plate .s-progress {
  flex: 0 1 8rem;
  margin-right: auto;
}
.s-home-hero__field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  background-color: var(--s-surface);
}
.s-home-hero__field .s-tracklist {
  background: var(--s-raised);
}
.s-home-hero__inspect {
  min-width: 0;
  display: flex;
  align-self: stretch;
  flex-direction: column;
  gap: var(--s-3);
  padding: var(--s-5);
  margin: var(--s-4);
  border-radius: var(--s-radius-md);
  box-shadow:
    inset 0 0 0 1px var(--s-line),
    var(--s-shadow-lift);
  background: var(--s-raised);
  overflow-wrap: anywhere;
}
.s-home-hero__inspect .s-cluster {
  justify-content: space-between;
}
.s-home-hero__level {
  margin-top: auto;
  padding-top: var(--s-3);
  border-top: 1px solid var(--s-line);
  display: grid;
  gap: var(--s-2);
}
.s-home-hero__inspect a {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--s-2);
  box-shadow: inset 0 0 0 1px var(--s-bar);
  background: var(--s-solid);
  color: var(--s-on-solid);
  min-height: var(--s-control-md);
  border-radius: var(--s-radius-pill);
  font: 520 var(--s-text-sm) / 1.4 var(--s-font-mono);
}
.s-home-hero__inspect a:hover {
  background: var(--s-copper-hover);
  color: var(--s-on-copper);
}
@container preview (min-width: 42rem) {
  .s-home-hero__field {
    grid-template-columns: minmax(0, 1fr) clamp(15.5rem, 36%, 19rem);
    min-height: 23rem;
  }
  .s-home-hero__inspect {
    margin-left: 0;
  }
}
@container s-main (min-width: 71rem) {
  .s-home-hero__inner {
    grid-template-columns: minmax(0, 37fr) minmax(0, 63fr);
    gap: var(--s-6);
  }
}
</style>
