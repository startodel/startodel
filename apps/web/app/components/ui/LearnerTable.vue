<script setup lang="ts">
import type { CohortLearner } from "../../ui-types/analytics";
import { useNarrow } from "../../ui-types/narrow";
import type { TableColumn } from "./Table.vue";
const props = withDefaults(
  defineProps<{
    learners: CohortLearner[];
    perPage?: number;
  }>(),
  { learners: () => [], perPage: 10 },
);
const sort = defineModel<{ key: string; dir: "asc" | "desc" } | undefined>("sort");
const page = defineModel<number>("page", { default: 1 });
const { t, n, locale } = useI18n();
const countArgs = useCountArgs();
const displayDate = useDisplayDate("short");
const root = useTemplateRef<HTMLElement>("root");
const narrow = useNarrow(root, 560);
const columns = computed<TableColumn<CohortLearner>[]>(() => [
  { key: "handle", label: t("analytics.learner"), sortable: true },
  {
    key: "progress",
    label: t("analytics.progress"),
    sortable: true,
    sortValue: (row) => (row.lessons ? row.read / row.lessons : 0),
    width: narrow.value ? "46%" : "30%",
  },
  ...(narrow.value
    ? []
    : [
        { key: "mastery", label: t("analytics.medianMastery"), sortable: true },
        { key: "lastActiveAt", label: t("analytics.lastActive"), sortable: true },
      ]),
]);
watch(sort, () => (page.value = 1));
</script>
<template>
  <div ref="root" class="s-learner-table">
    <UiTable
      v-model:sort="sort"
      :columns="columns"
      :rows="learners"
      :row-key="(row) => row.id"
      :caption="t('analytics.cohort')"
      :sort-locale="locale"
      :page="page"
      :per-page="perPage"
    >
      <template #cell-handle="{ row }">
        <span class="s-learner-table__learner">
          <UiAvatar v-if="!narrow" :name="row.handle" :src="row.avatarUrl" :size="24" />
          <span class="s-learner-table__name">
            <NuxtLinkLocale v-if="row.to" :to="row.to" class="s-learner-table__handle"
              ><bdi>@{{ row.handle }}</bdi></NuxtLinkLocale
            ><bdi v-else class="s-learner-table__handle">@{{ row.handle }}</bdi>
            <span v-if="row.revokedAt"
              >{{ t("analytics.revoked") }} · {{ displayDate(row.revokedAt) }}</span
            >
            <span v-if="row.leftAt">{{ t("analytics.left") }} · {{ displayDate(row.leftAt) }}</span>
            <time
              v-if="narrow && row.lastActiveAt"
              :datetime="row.lastActiveAt"
              class="s-learner-table__when"
              >{{ displayDate(row.lastActiveAt) }}</time
            >
          </span>
        </span>
      </template>
      <template #cell-progress="{ row }">
        <span class="s-learner-table__progress">
          <UiProgress
            :value="row.read"
            :max="row.lessons"
            size="sm"
            tone="neutral"
            :label="t('analytics.lessonsRead', { read: n(row.read), total: n(row.lessons) })"
          />
          <span class="s-learner-table__read" aria-hidden="true">{{
            t("analytics.readOf", { read: n(row.read), total: n(row.lessons) })
          }}</span>
          <UiMastery v-if="narrow && row.mastery !== null" :level="row.mastery" size="sm" />
        </span>
      </template>
      <template #cell-mastery="{ row }">
        <UiMastery v-if="row.mastery !== null" :level="row.mastery" size="sm" show="full" />
      </template>
      <template #cell-lastActiveAt="{ row }">
        <time v-if="row.lastActiveAt" :datetime="row.lastActiveAt">{{
          displayDate(row.lastActiveAt)
        }}</time
        ><span v-else>—</span>
      </template>
      <template #empty>{{ t("analytics.noLearners") }}</template>
    </UiTable>
    <div v-if="learners.length" class="s-learner-table__foot">
      <p class="s-learner-table__count">
        {{ t("analytics.learnerCount", countArgs(learners.length)) }}
      </p>
      <UiPagination
        v-if="learners.length > perPage"
        v-model:page="page"
        :total="learners.length"
        :per-page="perPage"
      />
    </div>
  </div>
</template>
<style scoped>
.s-learner-table {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-4);
}
.s-learner-table__learner {
  display: inline-flex;
  align-items: center;
  gap: var(--s-3);
  min-width: 0;
}
.s-learner-table__name {
  display: grid;
  gap: 0.125rem;
  min-width: 0;
}
.s-learner-table__handle {
  font: 600 var(--s-text-xs) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
  color: var(--s-ink);
}
.s-learner-table__when {
  font-size: var(--s-text-xs);
  font-weight: 400;
  color: var(--s-ink-3);
}
.s-learner-table__progress {
  display: grid;
  grid-template-columns: minmax(3rem, 1fr) auto;
  align-items: center;
  gap: var(--s-1) var(--s-3);
}
.s-learner-table__read {
  font: 500 var(--s-text-xs) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  min-width: 4.25rem;
  text-align: right;
  color: var(--s-ink-2);
}
.s-learner-table__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-3);
}
.s-learner-table__count {
  font: 500 var(--s-text-2xs) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--s-ink-3);
}
</style>
