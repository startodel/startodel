<script setup lang="ts">
import { programmeTopics, type NavItem, type NavTrack } from "../../ui-types/nav";

const props = defineProps<{ tracks: NavTrack[]; currentTrack?: string; review?: NavItem }>();
const emit = defineEmits<{ navigate: []; selectTrack: [slug: string] }>();
const { language, options, filtered } = useTrackLanguageFilter(() => props.tracks, false);
const outline = useRailOutline();
const view = ref("programme");
const search = ref("");
const field = useTemplateRef("field");
const track = computed(() => props.tracks.find((track) => track.id === outline?.value?.slug));
const topics = computed(() => (outline?.value ? programmeTopics(outline.value, search.value) : []));
const selected = computed(() => outline?.value?.slug ?? props.currentTrack);
const list = useTemplateRef("list");
const id = useId();
const route = useRoute();

function topicLink(parent: NavTrack, topic: string) {
  if (outline?.value?.topicTo) return outline.value.topicTo(topic);
  if (typeof parent.to !== "string") return parent.to;
  // Preserve the current Track address on a repeated pick. Never copy a Lesson query.
  if (parent.id === props.currentTrack)
    return { path: parent.to, query: { ...route.query, topic }, hash: route.hash };
  return { path: parent.to, query: { topic } };
}

// Opening a branch is local to the outline. Following its link changes the page.
const expanded = ref(new Set<string>());
watch(
  () => outline?.value?.current,
  (current, previous) => {
    if (previous) expanded.value.delete(previous);
    if (current) expanded.value.add(current);
  },
  { immediate: true },
);
// Start each search with all matches visible, without losing the reader's open branches.
const folded = ref(new Set<string>());
watch(search, () => folded.value.clear());
function isOpen(topic: string) {
  return search.value.trim() ? !folded.value.has(topic) : expanded.value.has(topic);
}
function toggle(topic: string) {
  const set = search.value.trim() ? folded.value : expanded.value;
  if (set.has(topic)) set.delete(topic);
  else set.add(topic);
}
function clearSearch() {
  search.value = "";
  field.value?.focus();
}

// Preserve the point the reader was browsing only for a round trip through the switcher.
let position: { path: string; top: number } | undefined;
watch(view, (next) => {
  if (next === "tracks" && list.value)
    position = { path: route.fullPath, top: list.value.scrollTop };
});
function selectTrack(slug: string) {
  position = undefined;
  view.value = "programme";
  emit("selectTrack", slug);
  emit("navigate");
}

// Reveal within the panel only. A Track page keeps its own scroll position and focus.
function revealCurrent() {
  const box = list.value;
  if (!box) return;
  if (view.value === "programme" && position) {
    const { path, top } = position;
    position = undefined;
    if (path === route.fullPath) {
      box.scrollTop = top;
      return;
    }
  }
  if (view.value === "programme" && search.value.trim()) {
    box.scrollTop = 0;
    return;
  }
  const lesson = box.querySelector<HTMLElement>('[aria-current="page"]');
  const item = lesson?.offsetHeight
    ? lesson
    : box.querySelector<HTMLElement>('[aria-current="location"]');
  if (!item) return;
  const rect = item.getBoundingClientRect();
  const bounds = box.getBoundingClientRect();
  if (rect.bottom > bounds.bottom || rect.top < bounds.top)
    box.scrollTop += rect.top - bounds.top - bounds.height / 3;
}
watch(
  [list, search, language, selected, () => outline?.value?.current, () => outline?.value?.lessonId],
  revealCurrent,
  { flush: "post" },
);
</script>
<template>
  <nav class="s-programme" :aria-label="$t('nav.tracks')">
    <div class="s-programme__views">
      <UiSegmented
        v-if="outline && track"
        v-model="view"
        :options="[
          { id: 'programme', label: $t('track.programme') },
          { id: 'tracks', label: $t('nav.allTracks') },
        ]"
        :label="$t('nav.tracks')"
        size="sm"
      />
      <h2 v-else class="s-eyebrow">{{ $t("nav.tracks") }}</h2>
    </div>
    <template v-if="outline && track && view === 'programme'">
      <div class="s-programme__head">
        <NuxtLinkLocale
          class="s-programme__track"
          :to="track.to"
          :title="outline.title"
          :aria-label="$t('nav.readingProgress', { title: outline.title, percent: track.percent })"
          @click="$emit('navigate')"
        >
          <strong>{{ outline.title }}</strong>
          <UiProgress
            :value="track.percent"
            :label="$t('dashboard.completion', { title: outline.title })"
            size="sm"
            show-value
          >
            <template #value><span class="s-rail__percent">{{ track.percent }}%</span></template>
          </UiProgress>
        </NuxtLinkLocale>
        <UiInput
          v-if="outline.topics.length"
          ref="field"
          v-model="search"
          type="search"
          size="sm"
          icon="search"
          :aria-label="$t('nav.searchProgramme')"
          :placeholder="$t('nav.searchProgramme')"
        >
          <template #trailing>
            <button
              v-if="search"
              type="button"
              class="s-programme__clear"
              :aria-label="$t('nav.clearSearch')"
              @click="clearSearch"
            >
              <UiIcon name="x" :size="14" />
            </button>
          </template>
        </UiInput>
      </div>
      <ol ref="list" class="s-programme__list" :aria-label="$t('nav.programme')">
        <li v-for="topic in topics" :key="topic.id">
          <div class="s-programme__row">
            <NuxtLinkLocale
              class="s-rail__topic"
              :aria-current="topic.id === outline.current ? 'location' : undefined"
              :to="topicLink(track, topic.id)"
              :title="topic.title"
              @click="$emit('navigate')"
            >
              <UiMasteryRing
                :level="
                  topic.id === outline.current ? (outline.mastery ?? topic.level) : topic.level
                "
                size="sm"
              />
              <span>{{ topic.title }}</span>
            </NuxtLinkLocale>
            <button
              v-if="topic.lessons.length"
              class="s-programme__toggle"
              type="button"
              :aria-label="$t('nav.topicLessons', { topic: topic.title })"
              :aria-controls="id + '-' + topic.id"
              :aria-expanded="isOpen(topic.id)"
              @click="toggle(topic.id)"
            >
              <UiIcon :name="isOpen(topic.id) ? 'chevron-down' : 'chevron-right'" :size="15" />
            </button>
          </div>
          <ol
            v-if="topic.lessons.length"
            :id="id + '-' + topic.id"
            :hidden="!isOpen(topic.id)"
            class="s-programme__lessons"
          >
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
        </li>
        <li v-if="!topics.length" class="s-programme__empty s-muted" role="status">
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
      <div v-if="options.length > 2" class="s-programme__head">
        <UiSelect
          v-model="language"
          size="sm"
          :label="$t('trackLanguage.filter')"
          :options="options"
        />
      </div>
      <ul ref="list" class="s-programme__list" :aria-label="$t('nav.allTracks')">
        <li v-for="item in filtered" :key="item.id">
          <NuxtLinkLocale
            :to="item.to"
            class="s-rail__item s-rail__item--track"
            :class="{ 'is-current': item.id === selected }"
            :aria-current="item.id === selected ? (outline ? 'location' : 'page') : undefined"
            :title="item.title"
            :aria-label="$t('nav.readingProgress', { title: item.title, percent: item.percent })"
            @click.exact="selectTrack(item.id)"
          >
            <span class="s-rail__label s-clamp-2">{{ item.title }}</span>
            <UiProgress
              size="sm"
              :label="$t('dashboard.completion', { title: item.title })"
              :value="item.percent"
              show-value
            >
              <template #value><span class="s-rail__percent">{{ item.percent }}%</span></template>
            </UiProgress>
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
  gap: var(--s-3);
  min-width: 0;
  min-height: 0;
  padding: var(--s-3) var(--s-1);
  font-size: var(--s-text-sm);
  color: var(--s-ink);
  overflow: auto;
}
.s-programme__views,
.s-programme__head {
  margin-inline: var(--s-3);
}
.s-programme__views {
  display: flex;
  flex: none;
  align-items: center;
  min-height: var(--s-control-sm);
}
.s-programme__views .s-segmented {
  flex: 1;
}
.s-programme__views :deep(.s-segmented__option) {
  flex: 1;
  text-align: center;
}
.s-programme__head {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
}
.s-programme__track,
.s-rail__item {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-2);
  overflow-wrap: anywhere;
  border-radius: var(--s-radius-sm);
}
.s-programme__track strong {
  font-size: var(--s-text-lg);
  font-weight: 600;
  line-height: 1.35;
  text-wrap: balance;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
}
.s-programme__track:hover strong {
  text-decoration: underline;
}
.s-programme__head :deep(input::-webkit-search-cancel-button) {
  appearance: none;
}
.s-programme__head .s-input:has(.s-programme__clear) {
  padding: 0 0 0 var(--s-2);
}
.s-programme__clear,
.s-programme__toggle {
  display: grid;
  place-items: center;
  flex: none;
  width: var(--s-control-sm);
  min-height: var(--s-control-sm);
  color: var(--s-muted);
  border-radius: var(--s-radius-sm);
}
.s-programme__clear {
  margin-block: -1px;
}
.s-programme__list {
  flex: 1 1 auto;
  min-height: 6rem;
  overflow: auto;
  overscroll-behavior: contain;
  padding: var(--s-1);
  scrollbar-width: thin;
}
.s-rail__item {
  position: relative;
  padding: var(--s-3) var(--s-2);
  font-size: var(--s-text-md);
  font-weight: 500;
  line-height: 1.4;
  text-wrap: balance;
}
.s-rail__item.is-current {
  font-weight: 650;
}
.s-rail__item.is-current::before {
  content: "";
  position: absolute;
  left: -3px;
  inset-block: var(--s-3);
  width: 3px;
  border-radius: var(--s-radius-pill);
  background: var(--s-copper);
}
.s-programme__row,
.s-rail__topic,
.s-rail__lesson,
.s-programme__review {
  display: flex;
  border-radius: var(--s-radius-sm);
}
.s-rail__topic,
.s-rail__lesson,
.s-programme__review {
  align-items: center;
  gap: var(--s-2);
  min-height: 2.75rem;
  padding: var(--s-2);
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.s-rail__topic {
  flex: 1;
  padding-right: 0;
  font-weight: 500;
  text-wrap: balance;
}
.s-rail__topic .s-mastery {
  flex: none;
}
.s-programme__row:has([aria-current]) {
  outline: 1px solid var(--s-copper);
  outline-offset: -1px;
  background: var(--s-raised);
}
.s-rail__topic[aria-current] {
  font-weight: 650;
}
.s-programme__lessons {
  margin: var(--s-1) 0 var(--s-2) var(--s-5);
  padding-left: var(--s-3);
  border-left: 1px solid var(--s-divider);
}
.s-rail__lesson {
  color: var(--s-muted);
  min-height: var(--s-control-sm);
}
.s-rail__lesson[aria-current] {
  box-shadow: inset 3px 0 var(--s-copper);
  background: var(--s-selected);
  color: var(--s-ink);
  font-weight: 600;
}
.s-programme__empty {
  padding: var(--s-2);
}
.s-programme__review {
  margin-inline: var(--s-1);
  flex: none;
  position: relative;
  font-weight: 600;
}
.s-programme__review::before {
  content: "";
  position: absolute;
  inset: calc(-1 * var(--s-2)) var(--s-2) auto;
  height: 1px;
  background: var(--s-line);
}
.s-programme__review .s-badge {
  margin-left: auto;
}
.s-rail__item:not(.is-current):hover,
.s-rail__topic:not([aria-current]):hover,
.s-rail__lesson:not([aria-current]):hover,
.s-programme__toggle:hover,
.s-programme__clear:hover,
.s-programme__review:hover {
  background: var(--s-hover);
}
.s-programme :is(a, button):focus-visible {
  outline-offset: -3px;
}
@media (max-width: 52rem) {
  .s-rail__topic,
  .s-programme__review {
    font-size: var(--s-text-md);
  }
}
</style>
