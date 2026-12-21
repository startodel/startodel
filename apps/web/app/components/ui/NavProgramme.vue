<script setup lang="ts">
import { programmeTopics, type NavTrack } from "../../ui-types/nav";

const props = defineProps<{ tracks: NavTrack[]; currentTrack?: string }>();
const emit = defineEmits<{ navigate: []; selectTrack: [slug: string] }>();
const { language, options, filtered } = useTrackLanguageFilter(() => props.tracks, false);
const outline = useRailOutline();
const view = ref<"programme" | "search" | "tracks">("programme");
const switcher = useTemplateRef("switcher");
const backButton = useTemplateRef("backButton");
const searchButton = useTemplateRef("searchButton");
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
  [() => outline?.value?.current, () => outline?.value?.lessonId],
  ([current], [previous]) => {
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
// Only the first matching substring is marked. The title stays plain text.
function titleParts(title: string) {
  const needle = search.value.trim().toLowerCase();
  const start = needle ? title.toLowerCase().indexOf(needle) : -1;
  if (start === -1) return [title];
  const end = start + needle.length;
  return [title.slice(0, start), title.slice(start, end), title.slice(end)];
}
function clearSearch() {
  search.value = "";
  field.value?.focus();
}

async function openSearch() {
  view.value = "search";
  await nextTick();
  field.value?.focus();
}
async function back() {
  const fromSearch = view.value === "search";
  search.value = "";
  view.value = "programme";
  await nextTick();
  (fromSearch ? searchButton : switcher).value?.focus({ preventScroll: true });
}
function onEscape(event: KeyboardEvent) {
  if (view.value === "programme" || event.defaultPrevented || event.isComposing) return;
  // The first Escape acts on the search, before the mobile dialog handles it.
  event.preventDefault();
  if (search.value) clearSearch();
  else void back();
}
function follow() {
  if (view.value === "search") {
    position = undefined;
    search.value = "";
    view.value = "programme";
  }
  emit("navigate");
}
function firstMatch(event: KeyboardEvent) {
  if (event.isComposing || !search.value.trim()) return;
  const first =
    list.value?.querySelector<HTMLAnchorElement>(
      ".s-programme__lessons:not([hidden]) .s-rail__lesson",
    ) ?? list.value?.querySelector<HTMLAnchorElement>(".s-rail__topic");
  if (!first) return;
  event.preventDefault();
  if (event.key === "ArrowDown") first.focus();
  else first.click();
}

// Restore only a round trip to the same page. A new destination should reveal its own row.
let position: { path: string; top: number } | undefined;
watch(view, (next) => {
  if (next !== "programme" && list.value)
    position = { path: route.fullPath, top: list.value.scrollTop };
});
async function openTracks() {
  view.value = "tracks";
  await nextTick();
  backButton.value?.focus({ preventScroll: true });
}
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
  if (view.value === "search") {
    box.scrollTop = 0;
    return;
  }
  const lesson = box.querySelector<HTMLElement>('[aria-current="page"]');
  const topic = box.querySelector<HTMLElement>('[aria-current="location"]');
  const item = lesson?.offsetHeight ? lesson : topic;
  if (!item) return;
  const rect = item.getBoundingClientRect();
  const bounds = box.getBoundingClientRect();
  if (rect.bottom <= bounds.bottom && rect.top >= bounds.top) return;
  // Keep the Topic above the Lesson when both fit, even on a short phone.
  const start = topic?.getBoundingClientRect().top;
  const top =
    start !== undefined && rect.bottom - start <= bounds.height
      ? start
      : rect.top - bounds.height / 3;
  box.scrollTop += top - bounds.top;
}
watch(
  [
    list,
    view,
    search,
    language,
    selected,
    () => outline?.value?.current,
    () => outline?.value?.lessonId,
  ],
  revealCurrent,
  { flush: "post" },
);
</script>
<template>
  <nav class="s-programme" :aria-label="$t('nav.tracks')" @keydown.esc="onEscape">
    <div class="s-programme__views">
      <template v-if="outline && track">
        <button
          v-if="view !== 'programme'"
          ref="backButton"
          type="button"
          class="s-programme__action"
          :aria-label="$t('track.backToProgramme')"
          @click="back"
        >
          <UiIcon name="chevron-left" :size="15" />
          {{ view === "search" ? $t("nav.searchTrack") : $t("nav.allTracks") }}
        </button>
        <template v-else>
          <button ref="switcher" type="button" class="s-programme__action" @click="openTracks">
            {{ $t("nav.allTracks") }}<UiIcon name="chevron-down" :size="13" />
          </button>
          <button
            v-if="outline.topics.length"
            ref="searchButton"
            type="button"
            class="s-programme__action"
            :title="$t('nav.searchProgramme')"
            @click="openSearch"
          >
            <UiIcon name="search" :size="15" />{{ $t("nav.search") }}
          </button>
        </template>
      </template>
      <h2 v-else class="s-eyebrow">{{ $t("nav.tracks") }}</h2>
    </div>
    <template v-if="outline && track && view !== 'tracks'">
      <div v-if="view === 'search'" class="s-programme__head">
        <UiInput
          ref="field"
          v-model="search"
          type="search"
          size="sm"
          icon="search"
          :aria-label="$t('nav.searchProgramme')"
          :placeholder="$t('nav.searchProgramme')"
          @keydown.enter.exact="firstMatch"
          @keydown.down.exact="firstMatch"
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
      <div ref="list" class="s-programme__list">
        <NuxtLinkLocale
          v-if="view === 'programme'"
          class="s-programme__track"
          :to="track.to"
          :title="outline.title"
          :aria-label="$t('nav.readingProgress', { title: outline.title, percent: track.percent })"
          @click="$emit('navigate')"
        >
          <strong>{{ outline.title }}</strong>
          <i18n-t keypath="nav.topicsRead" tag="span" class="s-label" scope="global">
            <template #percent
              ><span class="s-rail__percent">{{ $n(track.percent) }}%</span></template
            >
          </i18n-t>
        </NuxtLinkLocale>
        <p v-if="search.trim() && topics.length" class="s-programme__matches s-muted" role="status">
          {{ $t("nav.matchedTopics", { count: $n(topics.length) }) }}
        </p>
        <ol role="list" :aria-label="$t('nav.programme')">
          <li v-for="topic in topics" :key="topic.id">
            <div class="s-programme__row">
              <NuxtLinkLocale
                class="s-rail__topic"
                :aria-current="topic.id === outline.current ? 'location' : undefined"
                :to="topicLink(track, topic.id)"
                :title="topic.title"
                @click.exact="follow"
              >
                <span class="s-programme__number">{{
                  String(topic.ordinal).padStart(2, "0")
                }}</span>
                <span
                  ><template v-for="(part, index) in titleParts(topic.title)" :key="index"
                    ><mark v-if="index === 1">{{ part }}</mark
                    ><template v-else>{{ part }}</template></template
                  ></span
                >
                <span v-if="topic.blocked" class="s-sr">{{ $t("topicState.blocked") }}</span>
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
                  @click.exact="follow"
                >
                  <span :lang="lesson.lang"
                    ><template v-for="(part, index) in titleParts(lesson.title)" :key="index"
                      ><mark v-if="index === 1">{{ part }}</mark
                      ><template v-else>{{ part }}</template></template
                    ></span
                  >
                  <UiIcon
                    v-if="lesson.read && lesson.id !== outline.lessonId"
                    name="check"
                    :size="13"
                  />
                  <span class="s-sr">{{ $t(lesson.read ? "lesson.read" : "lesson.unread") }}</span>
                </NuxtLinkLocale>
              </li>
            </ol>
          </li>
          <li v-if="!topics.length" class="s-programme__empty s-muted" role="status">
            {{ search.trim() ? $t("nav.noMatches") : $t("track.empty") }}
          </li>
        </ol>
      </div>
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
  min-width: 0;
  min-height: 0;
  font-size: var(--s-text-sm);
  color: var(--s-ink);
  overflow: auto;
}
.s-programme__views {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-1);
  padding: var(--s-2) 0.625rem 0.375rem;
}
.s-programme__views h2 {
  padding: var(--s-3) var(--s-2);
}
.s-programme__action,
.s-programme__clear,
.s-programme__toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--s-2);
  min-width: 2.75rem;
  min-height: 2.75rem;
  border-radius: var(--s-radius-xs);
  color: var(--s-muted);
}
.s-programme__action {
  padding-inline: var(--s-2);
  font-weight: 500;
  line-height: 1.45;
}
.s-programme__clear,
.s-programme__toggle {
  flex: none;
}
.s-programme__head {
  margin: var(--s-1) var(--s-4) var(--s-3);
}
.s-programme__head :deep(input::-webkit-search-cancel-button) {
  appearance: none;
}
.s-programme__head .s-input {
  --_height: 2.875rem;
}
.s-programme__head .s-input:has(.s-programme__clear) {
  padding: 0 0 0 var(--s-2);
}
.s-programme__list {
  flex: 1 1 auto;
  min-height: 6rem;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 0 0.625rem var(--s-4);
  scrollbar-width: thin;
}
.s-programme__track,
.s-rail__item {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-2);
  overflow-wrap: anywhere;
}
.s-programme__track {
  margin: 0 var(--s-2) calc(var(--s-2) - 1px);
  padding: var(--s-1) 0 calc(var(--s-4) - 1px);
  border-bottom: 1px solid var(--s-line);
}
.s-programme__track strong {
  font-size: var(--s-text-md);
  font-weight: 600;
  line-height: 1.43;
  letter-spacing: -0.01em;
}
.s-programme__track:hover strong,
.s-rail__topic:hover {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.s-programme__track .s-label {
  font: 400 var(--s-text-xs) / 1.5 var(--s-font-mono);
  letter-spacing: -0.02em;
}
.s-rail__item {
  position: relative;
  padding: var(--s-3) var(--s-2);
  border-radius: var(--s-radius-sm);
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
.s-rail__lesson {
  display: flex;
  border-radius: var(--s-radius-xs);
}
.s-rail__topic,
.s-rail__lesson {
  color: var(--s-muted);
  min-height: 2.75rem;
  min-width: 0;
  overflow-wrap: anywhere;
}
.s-rail__topic {
  flex: 1;
  align-items: baseline;
  gap: 0.625rem;
  padding: 0.625rem 0 0.625rem var(--s-2);
  font-weight: 460;
  line-height: 1.45;
}
.s-programme__number {
  flex: none;
  min-width: 1.125rem;
  font: 400 var(--s-text-xs) / 1.45 var(--s-font-mono);
  letter-spacing: -0.02em;
  color: var(--s-muted);
}
.s-rail__topic[aria-current] {
  color: var(--s-ink);
  font-weight: 635;
}
.s-programme__lessons {
  margin: 2px var(--s-1) var(--s-2) calc(var(--s-4) - 1px);
  border-left: 1px solid var(--s-line);
}
.s-rail__lesson {
  position: relative;
  align-items: center;
  justify-content: space-between;
  gap: 0.375rem;
  padding: var(--s-2) var(--s-2) var(--s-2) 1.125rem;
  line-height: 1.52;
  font-weight: 420;
}
.s-rail__lesson[aria-current] {
  color: var(--s-ink);
  font-weight: 600;
}
.s-rail__lesson[aria-current]::before {
  position: absolute;
  inset-block: var(--s-2);
  left: -2px;
  width: 3px;
  border-radius: var(--s-radius-pill);
  background: var(--s-copper);
  content: "";
}
.s-programme mark {
  background: var(--s-selected);
  color: var(--s-ink);
  font-weight: 600;
}
.s-programme__matches,
.s-programme__empty {
  padding: var(--s-2);
}
.s-rail__item:not(.is-current):hover,
.s-rail__lesson:hover,
.s-programme__action:hover,
.s-programme__toggle:hover,
.s-programme__clear:hover {
  background: var(--s-hover);
  color: var(--s-ink);
}
.s-programme :is(a, button):focus-visible {
  outline-offset: -3px;
}
@media (max-width: 52rem) {
  .s-programme__views {
    border-bottom: 1px solid var(--s-line);
    margin-bottom: var(--s-2);
  }
  .s-rail__topic,
  .s-rail__lesson {
    font-size: var(--s-text-md);
  }
}
</style>
