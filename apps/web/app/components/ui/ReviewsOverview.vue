<script setup lang="ts">
import { calendarDay } from "@startodel/core";
import type { LinkTarget } from "../../ui-types/nav";
import type { ReviewQueue } from "../../ui-types/review";

const props = withDefaults(
  defineProps<{
    /** The Owner's review queue. Absent while it loads. */
    data?: ReviewQueue | null;
    loadFailed?: boolean;
    practiceTo?: (topicId: string) => LinkTarget;
    topicTo?: (topicId: string) => LinkTarget;
  }>(),
  {
    practiceTo: (topicId: string) => "/reviews/" + topicId + "/practice",
    topicTo: (topicId: string) => "/topics/" + topicId,
  },
);
defineEmits<{ retry: [] }>();
const { boxes, week, today, timeZone } = useReviewSchedule(() => props.data ?? undefined);
const formatInterval = useReviewInterval();
const displayDate = useDisplayDate("short", timeZone);

const { t, n } = useI18n();
const countArgs = useCountArgs();
const due = computed(() => props.data?.due ?? []);
const quizzes = computed(() => due.value.filter((item) => item.hasQuiz).length);
const mixed = computed(() => quizzes.value > 0 && quizzes.value < due.value.length);
const filter = ref<"all" | "quiz" | "agent">("all");
watch(mixed, () => {
  filter.value = "all";
});
const options = computed(
  () =>
    [
      { id: "all", label: t("review.all", { n: n(due.value.length) }) },
      { id: "quiz", label: t("review.quizzes", { n: n(quizzes.value) }) },
      { id: "agent", label: t("review.agents", { n: n(due.value.length - quizzes.value) }) },
    ] as const,
);
const dated = computed(() =>
  due.value.map((item) => ({
    item,
    overdue: calendarDay(new Date(item.dueAt), timeZone.value) < today.value,
  })),
);
const description = computed(() => {
  if (props.loadFailed || !due.value.length) return;
  const total = t("count.reviews", countArgs(due.value.length));
  const overdue = dated.value.filter((row) => row.overdue).length;
  return overdue ? t("review.summary", { total, n: n(overdue) }) : total;
});

// Keep the server order. A method filter replaces the feature with the complete matching list.
const featured = computed(() => (filter.value === "all" ? dated.value[0] : undefined));
const groups = computed(() => {
  const rows =
    filter.value === "all"
      ? dated.value.slice(1)
      : dated.value.filter(({ item }) => item.hasQuiz === (filter.value === "quiz"));
  return [
    {
      title: featured.value?.overdue ? t("review.moreOverdue") : t("review.overdue"),
      rows: rows.filter((row) => row.overdue),
    },
    {
      title: featured.value && !featured.value.overdue ? t("review.moreToday") : t("ui.today"),
      rows: rows.filter((row) => !row.overdue),
    },
  ].filter((group) => group.rows.length);
});
</script>

<template>
  <div class="s-stack s-reviews">
    <UiPageHeader :title="$t('nav.reviews')" :description="description">
      <template v-if="mixed && !loadFailed" #actions>
        <UiSegmented v-model="filter" :options="options" size="sm" :label="t('review.filter')" />
      </template>
    </UiPageHeader>
    <UiNotice v-if="loadFailed" tone="danger" :title="$t('review.load')"
      ><template #actions
        ><UiButton @click="$emit('retry')">{{ $t("common.retry") }}</UiButton></template
      ></UiNotice
    >
    <UiSkeletonList v-else-if="!data" variant="cards" />
    <template v-else>
      <UiEmptyState v-if="!due.length" compact icon="check" :title="$t('review.done')" />
      <UiReviewEntry
        v-if="featured"
        :key="featured.item.topicId"
        featured
        :item="featured.item"
        :overdue-date="featured.overdue ? displayDate(featured.item.dueAt) : undefined"
        :practice-to="practiceTo(featured.item.topicId)"
        :topic-to="topicTo(featured.item.topicId)"
      />
      <section v-for="group in groups" :key="group.title">
        <UiSectionHeading :title="group.title" :count="group.rows.length" />
        <UiReviewEntry
          v-for="{ item, overdue } in group.rows"
          :key="item.topicId"
          :item="item"
          :overdue-date="overdue ? displayDate(item.dueAt) : undefined"
          :practice-to="practiceTo(item.topicId)"
          :topic-to="topicTo(item.topicId)"
        />
      </section>
      <details v-if="data.upcoming.length" :open="!due.length" class="s-reviews__future">
        <summary>
          <UiIcon name="clock" />{{ t("review.upcoming") }}
          <span class="s-label">{{ n(data.upcoming.length) }}</span>
          <UiIcon name="chevron-down" />
        </summary>
        <UiTable
          dense
          :caption="$t('review.upcoming')"
          :rows="data.upcoming"
          :row-key="(row) => row.topicId"
          :columns="[
            { key: 'title', label: $t('progress.topic') },
            { key: 'box', label: $t('review.boxLabel') },
            { key: 'dueAt', label: $t('review.nextDate') },
          ]"
        >
          <template #cell-title="{ row }"
            ><NuxtLinkLocale class="s-link" :to="topicTo(row.topicId)">{{
              row.title
            }}</NuxtLinkLocale>
            <p v-if="row.level === 1 && row.hasQuiz">{{ $t("review.levelTwoHint") }}</p>
          </template>
          <template #cell-box="{ row }">{{ formatInterval(row.box) }}</template
          ><template #cell-dueAt="{ row }">{{ displayDate(row.dueAt) }}</template>
        </UiTable>
      </details>
      <p v-else class="s-muted">{{ t("review.none") }}</p>
      <details class="s-reviews__schedule">
        <summary>
          <UiIcon name="box" />{{ t("review.schedule") }}<UiIcon name="chevron-down" />
        </summary>
        <div class="s-columns" style="--s-col: 21rem">
          <UiReviewSchedule :week="week" :boxes="boxes" compact />
        </div>
      </details>
    </template>
  </div>
</template>

<style scoped>
.s-reviews {
  --s-gap: var(--s-5);
}
.s-reviews summary {
  display: flex;
  align-items: center;
  gap: var(--s-3);
  cursor: pointer;
  list-style: none;
  min-height: var(--s-12);
  color: var(--s-stone);
  font-weight: 550;
}
.s-reviews summary .s-icon:last-child {
  margin-left: auto;
}
.s-reviews details[open] > summary .s-icon:last-child {
  rotate: 180deg;
}
.s-reviews details {
  border-top: 1px solid var(--s-line);
}
.s-reviews details + details {
  margin-top: calc(-1 * var(--s-gap));
}
@container s-main (width < 36rem) {
  .s-reviews {
    --s-gap: var(--s-4);
  }
  .s-reviews :deep(.s-page-header__actions),
  .s-reviews :deep(.s-segmented) {
    width: 100%;
  }
  .s-reviews :deep(.s-segmented__option) {
    flex: auto;
    padding-inline: var(--s-1);
    overflow-wrap: anywhere;
  }
}
</style>
