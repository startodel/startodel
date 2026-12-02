<script setup lang="ts">
import type { FeaturedTrack } from "../../../composables/useFeaturedTrack";
import { publicBoardTopics } from "../../../utils/public-track";
import { publicTrackPath } from "../../../../shared/public-language";
const props = defineProps<{ index: number; track: FeaturedTrack }>();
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
  <UiChapter
    id="public"
    :index="index"
    :kicker="$t('home.readyMade.kicker')"
    :title="$t('home.readyMade.title')"
    :lead="$t('home.readyMade.study')"
  >
    <UiCard variant="live" padding="none" as="article">
      <div class="s-home-ready__cover">
        <div class="s-home-ready__about">
          <p class="s-label">
            {{ $t("count.topics", countArgs(topics.length)) }} ·
            {{ $t("count.lessons", countArgs(track.lessonCount)) }} ·
            {{ $t("home.readyMade.language", { language }) }}
          </p>
          <h3 class="s-heading s-home-ready__title" :lang="track.language">{{ track.title }}</h3>
          <p v-if="track.firstLesson" class="s-home-ready__first">
            {{ $t("home.readyMade.first") }}
            <NuxtLinkLocale
              class="s-link"
              :lang="track.firstLesson.originalLanguage"
              :to="track.firstLesson.to"
              >{{ track.firstLesson.title }}</NuxtLinkLocale
            >
          </p>
        </div>
        <UiButton variant="primary" size="lg" :to="path" icon-right="arrow-right">{{
          $t("next.openTrack")
        }}</UiButton>
      </div>
      <UiTrackMap
        v-if="topics.length"
        class="s-grid s-home-ready__map"
        :topics="topics"
        :edges="track.edges"
        :label="t('home.readyMade.map', { title: track.title })"
        :scroll-hint="$t('home.readyMade.pan')"
        outline
      />
    </UiCard>
  </UiChapter>
</template>
<style scoped>
.s-home-ready__cover {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-5) var(--s-8);
  padding: var(--s-6);
}
.s-home-ready__about {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-2);
  min-width: 0;
}
.s-home-ready__title {
  font-size: clamp(var(--s-text-2xl), 3.4cqi, var(--s-text-3xl));
}
.s-home-ready__first {
  color: var(--s-ink-2);
  font-size: var(--s-text-sm);
}
.s-card .s-home-ready__map {
  border-top: 1px solid var(--s-line);
  background-color: var(--s-bg);
}
</style>
