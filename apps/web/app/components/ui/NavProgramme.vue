<script setup lang="ts">
import { programmeTopics, type NavItem, type NavTrack } from "../../ui-types/nav";
const props = defineProps<{ tracks: NavTrack[]; currentTrack?: string; review?: NavItem }>();
defineEmits<{ navigate: [] }>();
const { language, options, filtered } = useTrackLanguageFilter(() => props.tracks, false);
const outline = useRailOutline();
const browse = ref(false);
const search = ref("");
const track = computed(() => props.tracks.find((track) => track.id === outline?.value?.slug));
const topics = computed(() => (outline?.value ? programmeTopics(outline.value, search.value) : []));
const list = useTemplateRef("list");
watchEffect(
  () => {
    const current = outline?.value?.current;
    if (!current || !list.value || search.value) return;
    const item =
      list.value.querySelector<HTMLElement>('[aria-current="page"]') ??
      list.value.querySelector<HTMLElement>('[aria-current="location"]');
    if (!item) return;
    const rect = item.getBoundingClientRect();
    const box = list.value.getBoundingClientRect();
    if (rect.bottom > box.bottom || rect.top < box.top)
      list.value.scrollTop += rect.top - box.top - box.height / 3;
  },
  { flush: "post" },
);
</script>
<template>
  <nav class="s-programme" :aria-label="$t('nav.tracks')">
    <template v-if="outline && track && !browse">
      <div class="s-programme__head">
        <button type="button" class="s-programme__back s-label" @click="browse = true">
          <UiIcon name="chevron-left" :size="14" />{{ $t("nav.allTracks") }}
        </button>
        <NuxtLinkLocale class="s-programme__track" :to="track.to" @click="$emit('navigate')">
          <strong>{{ outline.title }}</strong>
          <span class="s-rail__percent">{{ track.percent }}%</span>
        </NuxtLinkLocale>
        <UiProgress :value="track.percent" :label="outline.title" size="sm" />
        <UiInput
          v-model="search"
          type="search"
          size="sm"
          icon="search"
          :aria-label="$t('nav.searchProgramme')"
          :placeholder="$t('nav.searchProgramme')"
        />
      </div>
      <ol ref="list" class="s-programme__list" :aria-label="$t('nav.programme')">
        <li v-for="topic in topics" :key="topic.id" :data-paper="topic.index % 4">
          <div class="s-programme__row">
            <NuxtLinkLocale
              class="s-rail__topic"
              :aria-current="topic.id === outline.current ? 'location' : undefined"
              :to="
                outline.topicTo?.(topic.id) ??
                (typeof track.to === 'string'
                  ? { path: track.to, query: { topic: topic.id } }
                  : track.to)
              "
              :title="topic.title"
              @click="$emit('navigate')"
            >
              <UiMasteryRing
                :level="
                  topic.id === outline.current ? (outline.mastery ?? topic.level) : topic.level
                "
                size="sm"
              />
              <span class="s-clamp-2">{{ topic.title }}</span>
            </NuxtLinkLocale>
            <details
              v-if="topic.lessons.length"
              class="s-programme__group"
              :open="!!search.trim() || topic.id === outline.current"
            >
              <summary :aria-label="$t('nav.topicLessons', { topic: topic.title })">
                <UiIcon name="chevron-right" :size="15" />
              </summary>
              <ol class="s-programme__lessons">
                <li v-for="lesson in topic.lessons" :key="lesson.id">
                  <NuxtLinkLocale
                    class="s-rail__lesson"
                    :aria-current="lesson.id === outline.lessonId ? 'page' : undefined"
                    :to="
                      outline.lessonTo?.(lesson.id) ?? {
                        path: '/lessons/' + lesson.id,
                        query: { track: outline.slug },
                      }
                    "
                    @click="$emit('navigate')"
                  >
                    <UiIcon
                      :name="lesson.read ? 'check' : 'lesson'"
                      :label="$t(lesson.read ? 'lesson.read' : 'lesson.unread')"
                      :size="14"
                    />
                    <span :lang="lesson.lang">{{ lesson.title }}</span>
                  </NuxtLinkLocale>
                </li>
              </ol>
            </details>
          </div>
        </li>
        <li v-if="!topics.length" class="s-muted" role="status">
          {{ search.trim() ? $t("nav.noMatches") : $t("track.empty") }}
        </li>
      </ol>
      <NuxtLinkLocale
        v-if="review"
        :to="review.to"
        class="s-programme__review"
        @click="$emit('navigate')"
      >
        <UiIcon name="review" />{{ review.label
        }}<UiBadge v-if="review.count" variant="solid">{{ review.count }}</UiBadge>
      </NuxtLinkLocale>
    </template>
    <template v-else>
      <div class="s-programme__head">
        <button
          v-if="browse && track"
          type="button"
          class="s-programme__back s-label"
          @click="browse = false"
        >
          <UiIcon name="chevron-left" :size="14" />{{ $t("nav.programme") }}
        </button>
        <p class="s-eyebrow">{{ $t("nav.tracks") }}</p>
        <UiSelect
          v-if="options.length > 2"
          v-model="language"
          size="sm"
          :label="$t('trackLanguage.filter')"
          :options="options"
        />
      </div>
      <ul class="s-programme__list">
        <li v-for="item in filtered" :key="item.id">
          <NuxtLinkLocale
            :to="item.to"
            class="s-rail__item s-rail__item--track"
            :class="{ 'is-current': item.id === (outline?.slug ?? currentTrack) }"
            :aria-current="item.id === currentTrack && !outline ? 'page' : undefined"
            :title="item.title"
            @click="
              browse = false;
              $emit('navigate');
            "
          >
            <span class="s-rail__label s-clamp-2">{{ item.title }}</span>
            <span class="s-rail__percent">{{ item.percent }}%</span>
            <UiProgress size="sm" :label="item.title" :value="item.percent" />
          </NuxtLinkLocale>
        </li>
      </ul>
    </template>
  </nav>
</template>
<style scoped>
.s-programme {
  display: flex;
  flex-direction: column;
  gap: var(--s-4);
  min-width: 0;
  min-height: 0;
  padding: var(--s-4) var(--s-3);
  font-size: var(--s-text-sm);
  color: var(--s-ink);
  overflow: auto;
}
.s-programme__head {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
  padding-inline: var(--s-1);
}
.s-programme__back,
.s-programme__review {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  min-height: 2.75rem;
}
.s-programme__back {
  width: fit-content;
}
.s-programme__review {
  flex: none;
  border-top: 1px solid var(--s-line);
  padding: var(--s-3) var(--s-2) 0;
  font-weight: 600;
}
.s-programme__review .s-badge {
  margin-left: auto;
}
.s-programme__back:hover,
.s-programme__review:hover,
.s-programme__track:hover strong {
  text-decoration: underline;
}
.s-programme__track,
.s-rail__item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--s-2);
  align-items: center;
  overflow-wrap: anywhere;
}
.s-programme__track strong {
  font-size: var(--s-text-lg);
  font-weight: 620;
  line-height: 1.3;
}
.s-rail__percent {
  font: 500 var(--s-text-xs) / 1 var(--s-font-mono);
  color: var(--s-muted);
}
.s-rail__item {
  padding: var(--s-3);
  border-radius: var(--s-radius-sm);
  line-height: 1.45;
}
.s-rail__item .s-progress {
  grid-column: 1 / -1;
}
.s-programme__list {
  position: relative;
  display: flex;
  flex: 1 0 6rem;
  flex-direction: column;
  gap: var(--s-1);
  overflow: auto;
  padding: var(--s-1);
  scrollbar-width: thin;
}
.s-programme__list,
.s-programme__lessons {
  list-style: none;
}
.s-programme__row {
  position: relative;
}
.s-rail__topic,
.s-rail__lesson {
  display: flex;
  gap: var(--s-2);
  align-items: center;
  min-height: 2.75rem;
  padding: var(--s-2);
  line-height: 1.4;
  overflow-wrap: anywhere;
  border-radius: var(--s-radius-sm);
}
.s-rail__topic {
  padding-right: 2.75rem;
  font-weight: 550;
}
.s-rail__topic[aria-current] {
  box-shadow: inset 3px 0 var(--s-copper);
  background: var(--_paper);
  color: var(--_paper-ink);
}
.s-programme__group > summary {
  display: grid;
  place-items: center;
  position: absolute;
  top: 0;
  right: 0;
  width: 2.75rem;
  height: 2.75rem;
  color: var(--s-muted);
  cursor: pointer;
  border-radius: var(--s-radius-sm);
  list-style: none;
}
.s-programme__group > summary::-webkit-details-marker {
  display: none;
}
.s-programme__group[open] > summary .s-icon {
  rotate: 90deg;
}
.s-programme__lessons {
  margin: var(--s-1) 0 var(--s-2) var(--s-5);
  padding-left: var(--s-2);
  border-left: 1px solid var(--s-divider);
}
.s-rail__lesson {
  color: var(--s-muted);
}
.s-rail__item:hover,
.s-rail__topic:hover,
.s-rail__lesson:hover,
.s-programme__group > summary:hover {
  background: var(--s-well);
}
.s-rail__lesson[aria-current],
.s-rail__item.is-current {
  box-shadow: inset 3px 0 var(--s-copper);
  background: var(--s-selected);
  color: var(--s-ink);
  font-weight: 600;
}
</style>
