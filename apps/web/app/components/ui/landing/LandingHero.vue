<script setup lang="ts">
import type { FeaturedTrack } from "../../../composables/useFeaturedTrack";
import type { LinkTarget } from "../../../ui-types/nav";
import { publicBoardTopics } from "../../../utils/public-track";
import { publicTrackPath } from "../../../../shared/public-language";

const props = defineProps<{
  track?: FeaturedTrack | null;
  error?: boolean;
  signInTo?: LinkTarget;
  howTo?: LinkTarget;
}>();
defineEmits<{ signIn: [] }>();
const indexTag = useIndexTag();
const countArgs = useCountArgs();
const { locale } = useI18n();
const topics = computed(() =>
  props.track ? publicBoardTopics(indexTag, props.track.topics, props.track.edges) : [],
);
const languageName = computed(() =>
  props.track && props.track.language !== locale.value
    ? new Intl.DisplayNames(locale.value, { type: "language" }).of(props.track.language)
    : undefined,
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
      <figure v-if="track" class="hero__board">
        <figcaption class="hero__plate">
          <div class="s-stack">
            <h2 class="s-label">{{ $t("home.readyMade.title") }}</h2>
            <NuxtLinkLocale
              class="s-link"
              :to="publicTrackPath(track.slug)"
              :lang="track.language"
              >{{ track.title }}</NuxtLinkLocale
            >
            <span class="s-cluster">
              <UiBadge v-if="languageName" variant="outline" :title="$t('trackLanguage.label')">{{
                languageName
              }}</UiBadge>
              {{ $t("count.topics", countArgs(topics.length)) }}
            </span>
          </div>
          <div class="s-stack">
            <p>{{ $t("home.readyMade.study") }}</p>
            <p>{{ $t("home.readyMade.agent") }}</p>
            <UiButton size="sm" icon-right="arrow-right" :to="publicTrackPath(track.slug)">{{
              $t("next.openTrack")
            }}</UiButton>
          </div>
        </figcaption>
        <UiTrackMap
          v-if="topics.length"
          class="s-grid hero__map"
          :topics="topics"
          :edges="track.edges"
          :label="$t('home.graph.map', { title: track.title })"
          outline
        />
        <p v-if="topics.length" class="hero__legend">
          {{ $t("home.graph.prerequisites") }}
          <span class="hero__pan">{{ $t("home.graph.pan") }}</span>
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
  display: grid;
  gap: var(--s-4) var(--s-8);
  padding: var(--s-4);
  border-bottom: 1px solid var(--s-line);
  background: var(--s-surface);
  font-size: var(--s-text-sm);
  color: var(--s-ink-2);
}
.hero__plate .s-stack {
  --s-gap: var(--s-2);
  justify-items: start;
}
.hero__plate .s-link {
  font-size: var(--s-text-md);
  font-weight: 600;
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
  padding: var(--s-3) var(--s-4);
  background: var(--s-surface);
  border-top: 1px solid var(--s-line);
  font-size: var(--s-text-sm);
  color: var(--s-ink-2);
}
@container s-main (min-width: 48rem) {
  .hero__plate {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  }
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
