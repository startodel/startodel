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
const { t, n } = useI18n();
const countArgs = useCountArgs();
function task(id: string) {
  return props.exerciseTo?.(id) ?? "/exercises/" + id;
}
function lesson(id: string) {
  return props.lessonTo?.(id) ?? { path: "/lessons/" + id, query: { track: props.track } };
}
// Retain source numbers. A changed prerequisite never puts a finished task back in the queue.
const rows = computed(() => props.exercises.map((row, i) => ({ ...row, number: i + 1 })));
const pending = computed(() => rows.value.filter((row) => row.outcome === "not-started"));
const ready = computed(() => pending.value.filter((row) => !row.locked));
const waiting = computed(() => pending.value.filter((row) => row.locked));
const results = computed(() => rows.value.filter((row) => row.outcome !== "not-started"));
const next = computed(() => ready.value[0]);
const blocked = computed(() => waiting.value[0]);
const search = ref(props.initial?.search ?? "");
const searchOpen = ref(!!search.value);
const filter = ref<PracticeView["filter"]>(props.initial?.filter ?? "pending");
if (!pending.value.length && filter.value === "pending") filter.value = "results";
const filters = computed(
  () =>
    [
      { id: "pending", label: t("trackPractice.pending"), rows: pending.value },
      { id: "ready", label: t("trackPractice.available"), rows: ready.value },
      { id: "locked", label: t("trackPractice.needsLessons"), rows: waiting.value },
      { id: "all", label: t("trackPractice.every"), rows: rows.value },
    ] as const,
);
const current = computed(
  () => filters.value.find((item) => item.id === filter.value) ?? filters.value[0],
);
const menu = computed(() =>
  filters.value.map((item) => ({
    id: item.id,
    label: item.label,
    hint: n(item.rows.length),
    icon: item.id === filter.value ? ("check" as const) : undefined,
  })),
);
function select(id: string) {
  const item = filters.value.find((option) => option.id === id);
  if (item) filter.value = item.id;
}
const query = computed(() => search.value.trim().toLowerCase());
const overview = computed(() => filter.value === "pending" && !query.value);
const matches = computed(() => {
  const visible = filter.value === "results" ? results.value : current.value.rows;
  const text = query.value;
  // The featured exercise occupies one of the ten places on page one only.
  // Filtering and searching restore the complete list in source order.
  if (overview.value && next.value)
    return [next.value, ...visible.filter((row) => row !== next.value)];
  if (!text) return visible;
  const number = Number(text.replace(/^[#№]/, ""));
  return visible.filter(
    (row) =>
      row.number === number ||
      row.title.toLowerCase().includes(text) ||
      (row.outcome === "not-started" &&
        row.remaining.some((item) => item.title.toLowerCase().includes(text))),
  );
});
const size = 10;
const lastPage = Math.max(0, Math.floor((matches.value.length - 1) / size)) * size;
const offset = ref(Math.min(props.initial?.offset ?? 0, lastPage));
const range = computed(() =>
  t("trackPractice.range", {
    first: n(offset.value + 1),
    last: n(Math.min(offset.value + size, matches.value.length)),
    total: n(matches.value.length),
  }),
);
const showNext = computed(() => overview.value && !offset.value);
const page = computed(() =>
  matches.value.slice(showNext.value && next.value ? 1 : offset.value, offset.value + size),
);
const section = useTemplateRef("section");
const list = useTemplateRef("list");
const field = useTemplateRef("field");
const searchId = useId();
const heading = useId();
const solve = useId();
const expanded = ref(
  props.initial?.expanded ?? (next.value && blocked.value ? [blocked.value.id] : []),
);
function toggle(id: string, open: boolean) {
  if (open !== expanded.value.includes(id))
    expanded.value = open ? [...expanded.value, id] : expanded.value.filter((item) => item !== id);
}
defineExpose({
  snapshot: (): PracticeView => ({
    expanded: expanded.value,
    search: search.value,
    filter: filter.value,
    offset: offset.value,
    focus: section.value?.querySelector<HTMLElement>("[data-task]:focus-visible")?.dataset.task,
  }),
});
onMounted(() => {
  const focus = props.initial?.focus;
  if (!focus) return;
  const link = Array.from(section.value!.querySelectorAll<HTMLElement>("[data-task]")).find(
    (el) => el.dataset.task === focus,
  );
  (link ?? list.value)?.focus({ preventScroll: true });
});
watch(matches, () => {
  offset.value = 0;
});
async function changePage(delta: number) {
  offset.value += delta * size;
  await nextTick();
  list.value?.focus({ preventScroll: true });
  list.value?.scrollIntoView({ block: "start" });
}
async function toggleSearch() {
  searchOpen.value = !searchOpen.value;
  if (!searchOpen.value) {
    search.value = "";
    section.value?.querySelector<HTMLButtonElement>(".s-practice-search")?.focus();
    return;
  }
  await nextTick();
  field.value?.focus();
}
async function clear() {
  search.value = "";
  filter.value = pending.value.length ? "pending" : "results";
  searchOpen.value = true;
  await nextTick();
  field.value?.focus();
}
</script>
<template>
  <section
    ref="section"
    class="s-track-exercises s-stack"
    :aria-label="$t('trackProgress.exercises')"
  >
    <div v-if="showNext && next" class="s-practice-next">
      <p class="s-eyebrow">
        <UiIcon name="exercise" />{{
          $t("trackPractice.next", { n: $n(next.number, { minimumIntegerDigits: 2 }) })
        }}
      </p>
      <h2 :id="heading">{{ next.title }}</h2>
      <p v-if="next.goal" class="s-muted"><UiInline :text="next.goal" /></p>
      <UiButton
        :to="task(next.id)"
        :data-task="next.id"
        variant="primary"
        icon-right="arrow-right"
        :aria-labelledby="solve + ' ' + heading"
      >
        <span :id="solve">{{ $t("trackPractice.solve") }}</span>
      </UiButton>
    </div>
    <div v-else-if="showNext && blocked?.remaining[0]" class="s-practice-next">
      <p class="s-eyebrow"><UiIcon name="lesson" />{{ $t("trackPractice.noneReady") }}</p>
      <h2 :id="heading">{{ blocked.remaining[0].title }}</h2>
      <p class="s-muted">
        {{
          $t("trackPractice.unlock", {
            count: blocked.remaining.length,
            remaining: $t("trackPractice.lessons", countArgs(blocked.remaining.length)),
            number: $n(blocked.number, { minimumIntegerDigits: 2 }),
            title: blocked.title,
          })
        }}
      </p>
      <UiButton
        :to="lesson(blocked.remaining[0].id)"
        variant="primary"
        icon-right="arrow-right"
        :aria-labelledby="solve + ' ' + heading"
      >
        <span :id="solve">{{ $t("trackPractice.openLesson") }}</span>
      </UiButton>
    </div>
    <p
      v-else-if="!pending.length && !query && filter === 'results' && !offset"
      class="s-cluster s-subtitle"
    >
      <UiIcon name="check" /> {{ $t("trackPractice.done") }}
    </p>
    <div class="s-practice-tools" :class="{ 'is-searching': searchOpen }">
      <UiMenu :items="menu" align="start" @select="select">
        <UiButton class="s-practice-filter" variant="ghost" size="sm" icon-right="chevron-down">
          <span>{{ current.label }}</span>
          <span class="s-label">{{ $n(current.rows.length) }}</span>
        </UiButton>
      </UiMenu>
      <UiButton
        class="s-practice-history"
        size="sm"
        :variant="filter === 'results' ? 'secondary' : 'ghost'"
        :aria-pressed="filter === 'results'"
        icon="check"
        @click="filter = filter === 'results' && pending.length ? 'pending' : 'results'"
      >
        {{ $t("trackPractice.history") }} · {{ $n(results.length) }}
      </UiButton>
      <UiButton
        class="s-practice-search"
        size="sm"
        variant="ghost"
        :icon="searchOpen ? 'x' : 'search'"
        :label="$t('trackPractice.search')"
        :aria-controls="searchId"
        :aria-expanded="searchOpen"
        @click="toggleSearch"
      />
      <UiInput
        :id="searchId"
        ref="field"
        v-model="search"
        type="search"
        size="sm"
        icon="search"
        :aria-label="$t('trackPractice.search')"
        :placeholder="$t('trackPractice.search')"
        @keydown.esc="searchOpen && toggleSearch()"
      />
    </div>
    <div ref="list" class="s-practice-list" tabindex="-1">
      <p role="status" class="s-label" :class="{ 's-sr': matches.length > 0 }">
        {{ matches.length ? range : $t("ui.noMatch") }}
      </p>
      <UiTrackPracticeRows
        v-if="page.length"
        :rows="page"
        :exercise-to="task"
        :lesson-to="lesson"
        :expanded="expanded"
        @toggle="toggle"
      />
      <UiButton v-else-if="!matches.length" size="sm" icon="x" @click="clear">{{
        $t("trackPractice.reset")
      }}</UiButton>
    </div>
    <nav v-if="matches.length > size" class="s-cluster" :aria-label="$t('ui.pages')">
      <UiButton
        icon="chevron-left"
        :label="$t('ui.pagePrevious')"
        :disabled="!offset"
        @click="changePage(-1)"
      />
      <span class="s-label">{{ range }}</span>
      <UiButton
        icon="chevron-right"
        :label="$t('ui.pageNext')"
        :disabled="offset + size >= matches.length"
        @click="changePage(1)"
      />
    </nav>
  </section>
</template>
<style scoped>
.s-track-exercises {
  --s-gap: var(--s-3);
  width: min(100%, 41rem);
  overflow-wrap: anywhere;
}
.s-practice-next {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
  border: 1px solid var(--s-bar);
  background: var(--s-raised);
  border-radius: var(--s-radius-md);
  box-shadow: var(--s-shadow-lift);
  padding: var(--s-6);
  margin-bottom: var(--s-3);
}
.s-practice-next .s-eyebrow {
  display: flex;
  gap: var(--s-2);
  align-items: center;
  color: var(--s-copper);
}
.s-practice-next h2 {
  font: 585 clamp(1.5rem, 3.2cqi, 2rem) / 1.22 var(--s-font-read);
  letter-spacing: -0.02em;
  text-wrap: balance;
}
.s-practice-next .s-muted {
  font-size: var(--s-text-lg);
  line-height: 1.55;
  max-width: 50ch;
}
.s-practice-next .s-button {
  justify-self: start;
  margin-top: var(--s-2);
}
.s-practice-tools {
  display: flex;
  align-items: center;
  gap: var(--s-3);
}
.s-practice-tools .s-practice-filter {
  padding-inline: 0 var(--s-1);
  font: 580 var(--s-text-xl) / 1.3 var(--s-font-read);
}
.s-practice-filter :deep(.s-button__text) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-1) var(--s-2);
}
.s-practice-filter :deep(.s-button__text) > span {
  text-box: trim-both cap alphabetic;
}
.s-practice-filter .s-label {
  white-space: nowrap;
}
.s-practice-tools .s-practice-history {
  --_ink: var(--s-sage);
  margin-left: auto;
}
.s-practice-tools .s-practice-search {
  display: none;
}
.s-practice-tools .s-input {
  min-width: 0;
  width: 15rem;
}
.s-practice-list {
  scroll-margin-top: var(--s-5);
}
.s-practice-list > .s-button {
  margin-top: var(--s-3);
}
.s-track-exercises nav {
  justify-content: center;
}
@media (max-width: 52rem) {
  .s-practice-list {
    scroll-margin-top: var(--s-16);
  }
}
@container s-main (max-width: 39rem) {
  .s-track-exercises {
    --s-gap: var(--s-2);
  }
  .s-practice-next {
    padding: var(--s-5);
    margin-bottom: 0;
  }
  .s-practice-tools {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    gap: var(--s-1);
  }
  .s-practice-tools .s-practice-filter {
    justify-self: start;
    text-align: left;
    font-size: var(--s-text-lg);
    gap: var(--s-1);
  }
  .s-practice-filter :deep(.s-button__text) {
    column-gap: var(--s-1);
  }
  .s-practice-tools .s-practice-history {
    padding-inline: var(--s-2);
    gap: var(--s-1);
    font-size: var(--s-text-xs);
  }
  .s-practice-tools .s-practice-search {
    display: inline-flex;
  }
  .s-practice-tools .s-input {
    grid-column: 1 / -1;
    width: 100%;
  }
  .s-practice-tools:not(.is-searching) .s-input {
    display: none;
  }
}
@container s-main (max-width: 32rem) {
  .s-practice-next {
    padding: var(--s-4);
  }
  .s-practice-next h2 {
    font-size: var(--s-text-xl);
  }
  .s-practice-next .s-muted {
    font-size: var(--s-text-md);
  }
  .s-practice-next .s-button {
    justify-self: stretch;
  }
}
@container s-main (max-width: 22rem) {
  .s-practice-tools .s-practice-filter {
    font-size: var(--s-text-md);
  }
  .s-practice-tools .s-practice-history {
    padding-inline: var(--s-1);
  }
  .s-practice-history :deep(.s-icon) {
    display: none;
  }
}
</style>
