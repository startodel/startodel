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
const filter = ref<PracticeView["filter"]>(props.initial?.filter ?? "all");
const filters = computed(
  () =>
    [
      { id: "all", label: t("trackPractice.every"), rows: rows.value },
      { id: "ready", label: t("trackPractice.available"), rows: ready.value },
      { id: "locked", label: t("trackPractice.needsLessons"), rows: waiting.value },
      { id: "results", label: t("trackPractice.history"), rows: results.value },
    ] as const,
);
const query = computed(() => search.value.trim().toLowerCase());
const overview = computed(() => filter.value === "all" && !query.value);
const matches = computed(() => {
  const visible = filters.value.find((item) => item.id === filter.value)!.rows;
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
function clear() {
  search.value = "";
  filter.value = "all";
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
      <div>
        <p class="s-eyebrow">
          <UiIcon name="exercise" />{{
            $t("trackPractice.next", { n: $n(next.number, { minimumIntegerDigits: 2 }) })
          }}
        </p>
        <h2 :id="heading" class="s-subtitle">{{ next.title }}</h2>
      </div>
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
      <div>
        <p class="s-eyebrow"><UiIcon name="lesson" />{{ $t("trackPractice.noneReady") }}</p>
        <h2 :id="heading" class="s-subtitle">{{ blocked.remaining[0].title }}</h2>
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
      </div>
      <UiButton
        :to="lesson(blocked.remaining[0].id)"
        variant="primary"
        icon-right="arrow-right"
        :aria-labelledby="solve + ' ' + heading"
      >
        <span :id="solve">{{ $t("trackPractice.openLesson") }}</span>
      </UiButton>
    </div>
    <p v-else-if="showNext && !pending.length" class="s-cluster s-subtitle">
      <UiIcon name="check" /> {{ $t("trackPractice.done") }}
    </p>
    <div class="s-practice-tools">
      <UiInput
        ref="field"
        v-model="search"
        type="search"
        size="sm"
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
          :icon="item.id === 'results' ? 'check' : item.id === 'locked' ? 'lock' : undefined"
          @click="filter = item.id"
        >
          {{ item.label }} {{ $n(item.rows.length) }}
        </UiButton>
      </div>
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
  --s-gap: var(--s-4);
  overflow-wrap: anywhere;
}
.s-practice-next {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--s-4) var(--s-6);
  align-items: center;
  border: 1px solid var(--s-bar);
  background: var(--s-raised);
  border-radius: var(--s-radius-md);
  box-shadow: var(--s-shadow-lift);
  padding: var(--s-5) var(--s-6);
}
.s-practice-next .s-eyebrow {
  display: flex;
  gap: var(--s-2);
  align-items: center;
  color: var(--s-copper);
}
.s-practice-next .s-subtitle {
  margin-top: var(--s-2);
  font-size: clamp(var(--s-text-xl), 2.8cqi, 1.75rem);
  line-height: 1.25;
}
.s-practice-next .s-muted {
  margin-top: var(--s-2);
}
.s-practice-tools,
.s-practice-filters {
  display: flex;
  align-items: center;
  gap: var(--s-1);
}
.s-practice-tools {
  gap: var(--s-4);
  justify-content: space-between;
}
.s-practice-tools .s-input {
  flex: 1;
  min-width: 0;
  max-width: 18rem;
  order: 1;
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
@container s-main (max-width:54rem) {
  .s-practice-tools {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-2);
  }
  .s-practice-tools .s-input {
    order: 0;
    max-width: none;
  }
  .s-practice-filters {
    justify-content: space-between;
  }
}
@container s-main (max-width:39rem) {
  .s-practice-next {
    grid-template-columns: minmax(0, 1fr);
    padding: var(--s-4);
  }
  .s-practice-filters {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .s-practice-filters .s-button {
    padding-inline: var(--s-1);
    min-height: 2.75rem;
    font: 550 var(--s-text-sm)/1.4 var(--s-font-read);
  }
}
</style>
