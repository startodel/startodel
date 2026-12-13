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
const preview = computed(() => topics.value.slice(0, 3));
const language = computed(() =>
  new Intl.DisplayNames(locale.value, { type: "language" }).of(props.track.language),
);
</script>
<template>
  <UiChapter
    id="public"
    class="s-home-ready"
    :index="index"
    :kicker="$t('home.readyMade.kicker')"
    :title="$t('home.readyMade.title')"
    :lead="$t('home.readyMade.study')"
  >
    <div class="s-home-ready__cover">
      <div class="s-home-ready__about">
        <p class="s-label">
          <span dir="ltr">@{{ track.author }}</span> ·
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
      <UiButton size="lg" :to="path" icon-right="arrow-right">{{ $t("next.openTrack") }}</UiButton>
    </div>
    <ol
      v-if="topics.length"
      class="s-home-ready__topics"
      :aria-label="t('home.readyMade.map', { title: track.title })"
    >
      <li v-for="(topic, i) in preview" :key="topic.slug">
        <NuxtLinkLocale :to="path + '#topic-' + topic.slug" :lang="track.language">
          <span class="s-num">{{ String(i + 1).padStart(2, "0") }}</span>
          <strong>{{ topic.title }}</strong>
          <UiIcon
            v-if="
              track.edges.some(
                (edge) => edge.from === topic.slug && edge.to === preview[i + 1]?.slug,
              )
            "
            name="arrow-right"
          />
          <span v-if="topic.summary" class="s-muted">{{ topic.summary }}</span>
        </NuxtLinkLocale>
      </li>
    </ol>
    <details v-if="topics.length" class="s-home-ready__route" :open="topics.length > 3">
      <summary>{{ t("home.readyMade.map", { title: track.title }) }}</summary>
      <UiTrackMap
        class="s-grid s-home-ready__map"
        :topics="topics"
        :edges="track.edges"
        :label="t('home.readyMade.map', { title: track.title })"
        :scroll-hint="$t('home.readyMade.pan')"
        outline
      />
    </details>
  </UiChapter>
</template>
<style scoped>
.s-home-ready__cover {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-5) var(--s-8);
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
  color: var(--s-muted);
  font-size: var(--s-text-sm);
}
.s-home-ready :deep(.s-chapter__inner) {
  padding-block: var(--s-8);
  gap: var(--s-5);
}
.s-home-ready :deep(.s-chapter__head) {
  display: flex;
  align-items: center;
  gap: var(--s-4);
  flex-wrap: wrap;
}
.s-home-ready :deep(.s-chapter__title) {
  font-size: var(--s-text-lg);
}
.s-home-ready :deep(.s-chapter__lead) {
  font-size: var(--s-text-md);
}
.s-home-ready__topics {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
  border-top: 1px solid var(--s-line);
  padding-top: var(--s-5);
  gap: var(--s-6);
}
.s-home-ready__topics a {
  display: grid;
  align-items: center;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: var(--s-1) var(--s-3);
  overflow-wrap: anywhere;
  min-height: var(--s-control-md);
  height: 100%;
  padding: var(--s-4);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
  border: 1px solid var(--s-line);
  box-shadow: var(--s-shadow-contact);
}
.s-home-ready__topics strong {
  font-size: var(--s-text-xl);
  font-weight: 585;
  letter-spacing: -0.02em;
}
.s-home-ready__topics a:hover strong {
  color: var(--s-stone);
  text-decoration: underline;
}
.s-home-ready__topics .s-num {
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  background: var(--s-surface);
  color: var(--s-stone);
  border-radius: 50%;
  font-size: var(--s-text-sm);
}
.s-home-ready__topics .s-muted {
  grid-column: 2 / -1;
}
.s-home-ready__route {
  min-width: 0;
}
.s-home-ready__route summary {
  min-height: 2.75rem;
  padding-block: var(--s-3);
  cursor: pointer;
  color: var(--s-stone);
  font-weight: 550;
  overflow-wrap: anywhere;
}
.s-home-ready__map {
  background-color: var(--s-surface);
  border-radius: var(--s-radius-lg);
  box-shadow: var(--s-shadow-lift);
  overflow: hidden;
}
</style>
