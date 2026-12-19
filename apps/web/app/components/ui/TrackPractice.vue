<script setup lang="ts">
import type { PracticeView, TrackExerciseSummary } from "../../ui-types/exercise";
import type { LinkTarget } from "../../ui-types/nav";

const props = defineProps<{
  track: string;
  initial?: PracticeView;
  exercises: TrackExerciseSummary[];
  exerciseTo?: (id: string) => LinkTarget;
  lessonTo?: (id: string) => LinkTarget;
}>();
const { t } = useI18n();
const countArgs = useCountArgs();
function task(id: string) {
  return props.exerciseTo?.(id) ?? "/exercises/" + id;
}
function lesson(id: string) {
  return props.lessonTo?.(id) ?? { path: "/lessons/" + id, query: { track: props.track } };
}
// Number before filtering. Access can change independently of a recorded outcome.
const rows = computed(() => props.exercises.map((row, i) => ({ ...row, number: i + 1 })));
const ready = computed(() =>
  rows.value.filter((row) => !row.locked && row.outcome === "not-started"),
);
const locked = computed(() => rows.value.filter((row) => row.locked));
const waiting = computed(() => locked.value.filter((row) => row.outcome === "not-started"));
const results = computed(() => rows.value.filter((row) => row.outcome !== "not-started"));
const solved = computed(() => results.value.filter((row) => row.outcome === "solved").length);
// Group only identical sets. Two different requirements must never appear to be alternatives.
const groups = computed(() => [
  ...Map.groupBy(waiting.value, (row) =>
    JSON.stringify(row.remaining.map((lesson) => lesson.id).sort()),
  ),
]);
const preview = 4;
const expanded = ref(props.initial?.expanded ?? false);
const queue = useTemplateRef("queue");
async function toggleQueue(event: MouseEvent) {
  const button = event.currentTarget as HTMLButtonElement;
  expanded.value = !expanded.value;
  await nextTick();
  // The new links precede the button in tab order.
  const target = expanded.value ? queue.value?.children[preview]?.querySelector("a") : button;
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "nearest" });
}
// A short queue fits in two columns on desktop. Keep the disclosures in reach on phones.
onMounted(() => {
  if (!props.initial)
    expanded.value = ready.value.length <= 10 && matchMedia("(min-width: 52rem)").matches;
});
const catalog = ref(props.initial?.catalog ?? false);
const search = ref(props.initial?.search ?? "");
const filter = ref<PracticeView["filter"]>(props.initial?.filter ?? "all");
const filters = computed(
  () =>
    [
      { id: "all", label: t("trackPractice.every"), rows: rows.value },
      { id: "ready", label: t("trackPractice.available"), rows: ready.value },
      { id: "locked", label: t("trackPractice.needsLessons"), rows: locked.value },
      { id: "results", label: t("trackPractice.outcomes"), rows: results.value },
    ] as const,
);
const matches = computed(() => {
  const visible = filters.value.find((item) => item.id === filter.value)!.rows;
  const text = search.value.trim().toLowerCase();
  if (!text) return visible;
  const number = Number(text.replace(/^[#№]/, ""));
  return visible.filter((row) => row.number === number || row.title.toLowerCase().includes(text));
});
const size = 10;
// Returning from a solved exercise can remove the last item on the previous page.
const lastPage = Math.max(0, Math.floor((matches.value.length - 1) / size)) * size;
const offset = ref(Math.min(props.initial?.offset ?? 0, lastPage));
defineExpose({
  snapshot: (): PracticeView => ({
    expanded: expanded.value,
    catalog: catalog.value,
    search: search.value,
    filter: filter.value,
    offset: offset.value,
  }),
});
watch(matches, () => {
  offset.value = 0;
});
const list = useTemplateRef("list");
async function changePage(delta: number) {
  offset.value += delta * size;
  await nextTick();
  list.value?.focus({ preventScroll: true });
  list.value?.scrollIntoView({ block: "start" });
}
</script>
<template>
  <section class="s-track-exercises s-stack" :aria-label="$t('trackProgress.exercises')">
    <div class="s-practice-switch">
      <UiButton
        :variant="catalog ? 'ghost' : 'secondary'"
        :aria-pressed="!catalog"
        @click="catalog = false"
      >
        {{ $t("trackPractice.ready", { n: $n(ready.length) }) }}
      </UiButton>
      <UiButton
        :variant="catalog ? 'secondary' : 'ghost'"
        :aria-pressed="catalog"
        @click="catalog = true"
      >
        {{ $t("trackPractice.all", { n: $n(rows.length) }) }}
      </UiButton>
    </div>
    <template v-if="!catalog">
      <ol v-if="ready.length" ref="queue" class="s-practice-ready">
        <li
          v-for="row in expanded ? ready : ready.slice(0, preview)"
          :key="row.id"
          :value="row.number"
        >
          <NuxtLinkLocale :to="task(row.id)">
            <span class="s-label">{{ $n(row.number, { minimumIntegerDigits: 2 }) }}</span>
            <span>{{ row.title }}</span>
            <UiIcon name="arrow-right" />
          </NuxtLinkLocale>
        </li>
      </ol>
      <p v-else class="s-muted">
        {{ waiting.length ? $t("trackPractice.noneReady") : $t("trackPractice.done") }}
      </p>
      <UiButton
        v-if="ready.length > preview"
        size="sm"
        class="s-practice-more"
        :aria-expanded="expanded"
        :icon-right="expanded ? 'chevron-up' : 'chevron-down'"
        @click="toggleQueue"
      >
        {{
          expanded ? $t("ui.showLess") : $t("trackPractice.more", countArgs(ready.length - preview))
        }}
      </UiButton>
      <div v-if="waiting.length || results.length" class="s-practice-folds">
        <details v-if="waiting.length" :open="!ready.length">
          <summary>
            <UiIcon name="lock" />{{ $t("trackPractice.after") }}
            <span class="s-label">{{ $n(waiting.length) }}</span>
            <UiIcon name="chevron-down" />
          </summary>
          <div v-for="[key, items] in groups" :key="key" class="s-practice-group">
            <div>
              <span class="s-label">{{ $t("trackExercise.remaining") }}</span>
              <NuxtLinkLocale
                v-for="item in items[0]!.remaining"
                :key="item.id"
                class="s-link"
                :to="lesson(item.id)"
              >
                {{ item.title }}
              </NuxtLinkLocale>
            </div>
            <ol>
              <li v-for="row in items" :key="row.id" :value="row.number">
                <span class="s-label">{{ $n(row.number, { minimumIntegerDigits: 2 }) }}</span>
                {{ row.title }}
              </li>
            </ol>
          </div>
        </details>
        <details v-if="results.length" :open="!ready.length && !waiting.length">
          <summary>
            <UiIcon name="check" />{{ $t("trackPractice.history") }}
            <span class="s-label">{{ $n(results.length) }}</span>
            <UiIcon name="chevron-down" />
          </summary>
          <UiTrackPracticeRows :rows="results" :exercise-to="task" :lesson-to="lesson" />
        </details>
      </div>
    </template>
    <template v-else>
      <div class="s-cluster s-label">
        <span>{{ $t("trackExercise.solved", { count: $n(solved), total: $n(rows.length) }) }}</span>
        <span>{{ $t("trackExercise.withHelp", { count: $n(results.length - solved) }) }}</span>
      </div>
      <div class="s-practice-tools">
        <UiInput
          v-model="search"
          type="search"
          icon="search"
          :aria-label="$t('trackPractice.search')"
          :placeholder="$t('trackPractice.search')"
        />
        <div class="s-practice-filters">
          <UiButton
            v-for="item in filters"
            :key="item.id"
            size="sm"
            :variant="filter === item.id ? 'secondary' : 'ghost'"
            :aria-pressed="filter === item.id"
            @click="filter = item.id"
          >
            {{ item.label }} {{ $n(item.rows.length) }}
          </UiButton>
        </div>
      </div>
      <div ref="list" class="s-practice-list" tabindex="-1">
        <p role="status" class="s-label">
          {{
            matches.length
              ? $t("trackPractice.range", {
                  first: $n(offset + 1),
                  last: $n(Math.min(offset + size, matches.length)),
                  total: $n(matches.length),
                })
              : $t("ui.noMatch")
          }}
        </p>
        <UiTrackPracticeRows
          v-if="matches.length"
          :rows="matches.slice(offset, offset + size)"
          :exercise-to="task"
          :lesson-to="lesson"
        />
      </div>
      <nav v-if="matches.length > size" class="s-cluster" :aria-label="$t('ui.pages')">
        <UiButton
          icon="chevron-left"
          :label="$t('ui.pagePrevious')"
          :disabled="!offset"
          @click="changePage(-1)"
        />
        <UiButton
          icon="chevron-right"
          :label="$t('ui.pageNext')"
          :disabled="offset + size >= matches.length"
          @click="changePage(1)"
        />
      </nav>
    </template>
  </section>
</template>
<style scoped>
.s-track-exercises {
  --s-gap: var(--s-4);
  overflow-wrap: anywhere;
}
.s-practice-list {
  scroll-margin-top: var(--s-5);
}
.s-practice-switch,
.s-practice-filters,
.s-practice-tools,
.s-practice-folds summary {
  display: flex;
  gap: var(--s-2);
  align-items: center;
}
.s-practice-switch .s-button {
  font-family: var(--s-font-read);
  font-size: var(--s-text-md);
  font-weight: 600;
}
.s-practice-ready,
.s-practice-group {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--s-3);
}
.s-practice-ready,
.s-practice-group ol {
  list-style: none;
}
.s-practice-ready li:last-child:nth-child(odd) {
  grid-column: 1/-1;
}
.s-practice-ready a {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: var(--s-5);
  align-items: center;
  min-height: var(--s-20);
  height: 100%;
  padding: var(--s-4) var(--s-5);
  border: 1px solid var(--s-line);
  background: var(--s-raised);
  border-radius: var(--s-radius-md);
  box-shadow: var(--s-shadow-contact);
  font: 550 var(--s-text-lg) / 1.4 var(--s-font-read);
  color: var(--s-ink);
}
.s-practice-ready a:hover {
  border-color: var(--s-stone);
}
.s-practice-ready .s-icon {
  color: var(--s-stone);
}
.s-practice-more,
.s-track-exercises nav {
  align-self: center;
  justify-self: center;
}
.s-practice-folds {
  margin-top: var(--s-2);
  border-bottom: 1px solid var(--s-line);
}
.s-practice-folds details,
.s-practice-group {
  border-top: 1px solid var(--s-line);
}
.s-practice-folds summary {
  cursor: pointer;
  min-height: var(--s-16);
  padding: var(--s-3);
  gap: var(--s-3);
  list-style: none;
  font-size: var(--s-text-lg);
  font-weight: 600;
  scroll-margin-top: var(--s-16);
}
.s-practice-folds summary::-webkit-details-marker {
  display: none;
}
.s-practice-folds summary:hover {
  background: var(--s-hover);
}
.s-practice-folds summary .s-icon:last-child {
  margin-inline-start: auto;
}
.s-practice-folds details[open] summary .s-icon:last-child {
  rotate: 180deg;
}
.s-practice-group {
  padding: var(--s-4) var(--s-3);
  gap: var(--s-6);
}
.s-practice-group li {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--s-3);
  align-items: baseline;
  font-weight: 550;
}
.s-practice-group li + li {
  margin-top: var(--s-3);
}
.s-practice-group .s-link {
  display: block;
  width: fit-content;
  margin-top: var(--s-1);
}
.s-practice-filters {
  flex-wrap: wrap;
}
.s-practice-tools .s-input {
  flex: 1;
  min-width: 0;
}
.s-practice-list p {
  margin-bottom: var(--s-2);
}
@media (max-width: 52rem) {
  .s-practice-list {
    scroll-margin-top: var(--s-16);
  }
}
@container s-main (max-width:55rem) {
  .s-practice-tools {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }
  .s-practice-filters {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container s-main (max-width:44rem) {
  .s-practice-ready,
  .s-practice-group {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-2);
  }
  .s-practice-ready a,
  .s-practice-folds summary {
    padding: var(--s-3);
    min-height: 3.5rem;
    gap: var(--s-3);
    font-size: var(--s-text-md);
  }
  .s-practice-folds summary {
    padding-inline: var(--s-1);
    gap: var(--s-2);
  }
  .s-practice-group .s-link {
    padding-block: var(--s-2);
  }
  .s-practice-switch .s-button,
  .s-practice-filters .s-button {
    min-height: 2.75rem;
    flex: 1 1 auto;
    padding-inline: var(--s-2);
    font: 550 var(--s-text-sm) / 1.4 var(--s-font-read);
  }
}
</style>
