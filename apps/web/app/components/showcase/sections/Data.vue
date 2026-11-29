<script setup lang="ts">
import type { TableColumn } from "../../ui/Table.vue";
import type { ProgressTopic } from "../../../utils/progress-data";
import { sampleActivity, sampleBoardTopics } from "../sample";
import { sampleProgressTopics } from "../sample-specimens";
const indexTag = useIndexTag();
const sampleTopics = sampleBoardTopics(indexTag);
const displayDate = useDisplayDate("short");
const progressTopics = sampleProgressTopics(sampleTopics);
const topicCount = progressTopics.length;
// The table sorts and pages itself. The page only holds the two models, as UiProgressTopics does.
const sort = ref<{ key: string; dir: "asc" | "desc" } | undefined>({
  key: "nextReview",
  dir: "asc",
});
const tablePage = ref(1);
const tablePerPage = 8;
watch(sort, () => {
  tablePage.value = 1;
});
const columns: TableColumn<ProgressTopic>[] = [
  { key: "ordinal", label: "Ref", sortable: true, width: "4rem" },
  { key: "title", label: "Topic", sortable: true },
  { key: "level", label: "Mastery", sortable: true },
  { key: "read", label: "Lessons", align: "right", sortable: true },
  {
    key: "nextReview",
    label: "Next review",
    align: "right",
    sortable: true,
    sortValue: (row) => (row.nextReview ? Date.parse(row.nextReview) : null),
  },
];
const specimenDay = "2026-11-28";
const activityItems = sampleActivity(specimenDay).slice(0, 4);
</script>
<template>
  <ShowcaseSection id="data" title="Data" :index="7">
    <ShowcaseSpecimen
      id="specimen-table"
      label="Table · sorting and pages"
      note="A sortable header is a button: Enter or Space sorts, then reverses, then clears. The column in use carries aria-sort. The whole list is sorted before it is cut into pages, and a row without a value stays last in both directions"
      layout="stack"
    >
      <UiTable
        v-model:sort="sort"
        :columns="columns"
        :rows="progressTopics"
        :row-key="(r) => r.id"
        caption="Topics and their next review"
        sort-locale="en"
        :page="tablePage"
        :per-page="tablePerPage"
      >
        <template #cell-ordinal="{ row }"
          ><span class="s-label">{{ indexTag("topic", row.ordinal) }}</span></template
        >
        <template #cell-title="{ row }"><strong>{{ row.title }}</strong></template>
        <template #cell-level="{ row }"><UiMastery :level="row.level" show="full" /></template>
        <template #cell-read="{ row }"
          ><span class="s-num">{{ row.read }} / {{ row.lessons }}</span></template
        >
        <template #cell-nextReview="{ row }">
          <time v-if="row.nextReview" :datetime="row.nextReview">{{
            displayDate(row.nextReview)
          }}</time>
          <span v-else class="s-muted">not scheduled</span>
        </template>
      </UiTable>
      <div class="s-cluster">
        <UiPagination
          v-model:page="tablePage"
          :total="topicCount"
          :per-page="tablePerPage"
          label="Topics"
        />
        <span class="push" />
        <p class="s-mono s-muted" role="status">
          {{ sort ? sort.key + " · " + sort.dir : "not sorted" }} · page {{ tablePage }}
        </p>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-table-empty"
      label="Table · dense and empty"
      layout="block"
      flush
    >
      <UiTable :columns="columns" :rows="[]" :row-key="(r) => r.id" caption="No topics" dense>
        <template #empty>No Topics match this filter.</template>
      </UiTable>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-timeline" label="Timeline" layout="block">
      <ol class="timeline">
        <UiTimelineItem
          kind="Grill verdict"
          title="Node.js runtime internals · 15 questions"
          time="Today, 14:20"
          datetime="2026-11-25T14:20"
          icon="grill"
          tone="copper"
        >
          <span class="verdicts"
            ><UiVerdict verdict="strong" size="sm" /> 9 <UiVerdict verdict="partial" size="sm" /> 4
            <UiVerdict verdict="weak" size="sm" /> 2</span
          >
        </UiTimelineItem>
        <UiTimelineItem
          kind="Mastery"
          title="Timers and scheduling reached level 2"
          time="Today, 11:02"
          icon="check"
          tone="verdigris"
        >
          <UiMastery :level="2" show="full" />
        </UiTimelineItem>
        <UiTimelineItem
          kind="Review result"
          title="Event loop phases moved to a 35-day review interval"
          time="Yesterday"
          icon="review"
        />
        <UiTimelineItem
          kind="Review result"
          title="Async functions under the hood returned to a 1-day review interval"
          time="22 Nov"
          icon="review"
          tone="oxide"
        />
        <UiTimelineItem kind="Lesson read" title="When does a timer actually run?" time="21 Nov" />
      </ol>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-activity-timeline"
      label="Activity timeline"
      note="Dated Activity. Short on the Dashboard, with the result of each entry on Progress"
      layout="grid"
    >
      <UiActivityTimeline :items="activityItems" />
      <UiActivityTimeline :items="activityItems" details />
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
.push {
  margin-left: auto;
}
.timeline {
  list-style: none;
  max-width: 36rem;
}
.verdicts {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-2);
  font: 500 var(--s-text-sm) / 1 var(--s-font-mono);
  font-stretch: 75%;
}
</style>
