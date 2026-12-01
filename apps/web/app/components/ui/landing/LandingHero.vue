<script setup lang="ts">
import { COMPLETE_LEVEL } from "@startodel/core";
import type { LinkTarget } from "../../../ui-types/nav";
defineProps<{ error?: boolean; signInTo?: LinkTarget; howTo?: LinkTarget }>();
defineEmits<{ signIn: [] }>();
const indexTag = useIndexTag();
const { t } = useI18n();

const topics = computed(() => [
  { id: "plans", tag: indexTag("topic", 1), title: t("home.graph.plans"), level: 4 },
  { id: "statistics", tag: indexTag("topic", 2), title: t("home.graph.statistics"), level: 3 },
  { id: "estimates", tag: indexTag("topic", 3), title: t("home.graph.estimates"), level: 3 },
  { id: "joins", tag: indexTag("topic", 4), title: t("home.graph.joins"), level: 2 },
  { id: "hash", tag: indexTag("topic", 5), title: t("home.graph.hash"), level: 2 },
  { id: "memory", tag: indexTag("topic", 6), title: t("home.graph.memory"), level: 1 },
  { id: "parallel", tag: indexTag("topic", 7), title: t("home.graph.parallel"), level: 0 },
  { id: "indexes", tag: indexTag("topic", 8), title: t("home.graph.indexes"), level: 2 },
  { id: "scans", tag: indexTag("topic", 9), title: t("home.graph.scans"), level: 0 },
  { id: "cost", tag: indexTag("topic", 10), title: t("home.graph.cost"), level: 1 },
  { id: "parameters", tag: indexTag("topic", 11), title: t("home.graph.parameters"), level: 0 },
  { id: "analysis", tag: indexTag("topic", 12), title: t("home.graph.analysis"), level: 0 },
]);
const edges = [
  { from: "plans", to: "statistics" },
  { from: "plans", to: "indexes" },
  { from: "plans", to: "cost" },
  { from: "statistics", to: "estimates" },
  { from: "statistics", to: "joins" },
  { from: "statistics", to: "parallel" },
  { from: "estimates", to: "hash" },
  { from: "joins", to: "memory" },
  { from: "hash", to: "memory" },
  { from: "indexes", to: "scans" },
  { from: "cost", to: "parameters" },
  { from: "scans", to: "analysis" },
  { from: "parameters", to: "analysis" },
];
const topicsAtThreshold = computed(
  () => topics.value.filter((topic) => topic.level >= COMPLETE_LEVEL).length,
);
</script>
<template>
  <section id="home" class="hero">
    <div class="s-page hero__inner">
      <div class="hero__copy">
        <UiNotice v-if="error" tone="danger" :title="$t('login.error')" />
        <p class="s-label hero__kicker">{{ $t("home.hero.kicker") }}</p>
        <h1 class="s-display hero__title">{{ $t("home.hero.heading") }}</h1>
        <div class="hero__description">
          <p class="hero__lead">{{ $t("home.hero.agent") }}</p>
          <p class="hero__track">{{ $t("home.hero.track") }} {{ $t("home.hero.progress") }}</p>
        </div>
        <div class="s-cluster hero__actions">
          <UiButton
            variant="primary"
            size="lg"
            icon-right="arrow-right"
            :to="signInTo"
            target="_self"
            @click="$emit('signIn')"
            >{{ $t("nav.signIn") }}</UiButton
          >
          <UiButton size="lg" variant="ghost" icon-right="arrow-right" :to="howTo">{{
            $t("home.how.title")
          }}</UiButton>
        </div>
        <p class="hero__note">{{ $t("home.hero.note") }}</p>
      </div>
      <figure class="hero__board">
        <figcaption class="hero__plate">
          <span>{{ $t("home.graph.plate") }}</span>
          <span
            ><i aria-hidden="true" />{{
              $t("home.graph.count", {
                level: $n(COMPLETE_LEVEL),
                count: $n(topicsAtThreshold),
                total: $n(topics.length),
              })
            }}</span
          >
        </figcaption>
        <UiTrackMap
          class="s-grid hero__map"
          :topics="topics"
          :edges="edges"
          :label="$t('home.graph.map')"
        />
        <p class="hero__legend">
          <UiMastery :level="2" show="bars" />
          <span
            >{{ $t("home.graph.levels") }}
            {{ $t("home.graph.ready", { ready: $t("topicState.ready") }) }}
            <span class="hero__pan">{{ $t("home.graph.pan") }}</span></span
          >
        </p>
      </figure>
    </div>
  </section>
</template>
<style scoped>
.hero {
  border-bottom: 1px solid var(--s-line);
}
.hero__inner {
  display: grid;
  gap: var(--s-10);
  padding-block: clamp(var(--s-8), 5cqi, var(--s-16)) var(--s-10);
}
.hero__copy {
  display: grid;
  gap: var(--s-5);
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
}
.hero__kicker {
  color: var(--s-copper);
}
.hero__title {
  font-size: clamp(2.125rem, 5cqi, var(--s-text-4xl));
}
.hero__description {
  display: grid;
  align-content: start;
  gap: var(--s-3);
}
.hero__lead {
  max-width: 38rem;
  font-size: var(--s-text-lg);
  line-height: 1.5;
  color: var(--s-ink-2);
  text-wrap: pretty;
}
.hero__actions {
  margin-top: var(--s-2);
}
.hero__note {
  font-size: var(--s-text-sm);
  color: var(--s-ink-3);
}
.hero__board {
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-lg);
  background: var(--s-sunken);
  box-shadow: var(--s-shadow-3);
  overflow: hidden;
}
.hero__plate {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--s-1) var(--s-4);
  padding: var(--s-3) var(--s-4);
  border-bottom: 1px solid var(--s-line);
  background: var(--s-surface);
  font: 500 var(--s-text-2xs) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--s-ink-3);
}
.hero__plate span {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
}
.hero__plate i {
  width: var(--s-2);
  height: var(--s-2);
  border-radius: 50%;
  background: var(--s-copper-fill);
}
.hero__board .hero__map {
  padding: var(--s-2);
}

.hero__inner,
.hero__board {
  min-width: 0;
}
.hero__track {
  max-width: 58ch;
  color: var(--s-ink-2);
}
.hero__legend {
  display: flex;
  align-items: baseline;
  gap: var(--s-3);
  padding: var(--s-3) var(--s-4);
  background: var(--s-surface);
  border-top: 1px solid var(--s-line);
  font-size: var(--s-text-sm);
  color: var(--s-ink-2);
}
@container s-main (min-width: 48rem) {
  .hero__pan {
    display: none;
  }
}
@container s-main (min-width: 55rem) {
  .hero__copy {
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    column-gap: var(--s-12);
  }
  .hero__copy > .s-notice,
  .hero__kicker {
    grid-column: 1 / -1;
  }
  .hero__title {
    grid-column: 1;
  }
  .hero__description {
    grid-column: 2;
  }
  .hero__actions {
    grid-column: 1;
  }
  .hero__note {
    grid-column: 2;
    align-self: center;
  }
}
</style>
