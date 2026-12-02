<script setup lang="ts">
import type { FeaturedTrack } from "../../../composables/useFeaturedTrack";
import { publicBoardTopics } from "../../../utils/public-track";
import { publicTrackPath } from "../../../../shared/public-language";
const props = defineProps<{ track: FeaturedTrack }>();
const { t, locale } = useI18n();
const indexTag = useIndexTag();
const countArgs = useCountArgs();
const path = computed(() => publicTrackPath(props.track.slug));
const topics = computed(() => publicBoardTopics(indexTag, props.track.topics, props.track.edges));
const language = computed(() =>
  new Intl.DisplayNames(locale.value, { type: "language" }).of(props.track.language),
);
</script>
<template>
  <UiLandingBand id="public" :title="$t('home.readyMade.title')">
    <template #intro><p>{{ $t("home.readyMade.study") }}</p></template>
    <article class="s-home-track">
      <div class="s-home-track__cover">
        <p class="s-label">
          {{ $t("count.topics", countArgs(topics.length)) }} ·
          {{ $t("home.readyMade.language", { language }) }}
        </p>
        <h3 class="s-heading" :lang="track.language">{{ track.title }}</h3>
        <UiButton :to="path" icon-right="arrow-right">{{ $t("next.openTrack") }}</UiButton>
      </div>
      <div v-if="track.firstLesson" class="s-home-track__lesson">
        <span class="s-label">{{ $t("home.readyMade.first") }}</span>
        <NuxtLinkLocale
          class="s-link"
          :lang="track.firstLesson.originalLanguage"
          :to="track.firstLesson.to"
          >{{ track.firstLesson.title }}</NuxtLinkLocale
        >
      </div>
      <details v-if="topics.length" class="s-home-track__details">
        <summary>{{ $t("track.graph") }}</summary>
        <UiTrackMap
          class="s-grid"
          :topics="topics"
          :edges="track.edges"
          :label="t('home.graph.map', { title: track.title })"
          :scroll-hint="$t('home.graph.pan')"
          outline
        />
      </details>
    </article>
  </UiLandingBand>
</template>
<style scoped>
.s-home-track {
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
  overflow: hidden;
}
.s-home-track__cover {
  display: grid;
  justify-items: start;
  gap: var(--s-4);
  padding: var(--s-6);
  border-inline-start: var(--s-1) solid var(--s-copper-fill);
}
.s-home-track h3 {
  font-size: clamp(var(--s-text-2xl), 3cqi, var(--s-text-3xl));
}
.s-home-track__lesson {
  display: grid;
  gap: var(--s-1);
  padding: var(--s-3) var(--s-6);
  border-top: 1px solid var(--s-line);
}
.s-home-track__details {
  border-top: 1px solid var(--s-line);
}
.s-home-track__details summary {
  padding: var(--s-3) var(--s-6);
  font-weight: 600;
  cursor: pointer;
}
</style>
