<script setup lang="ts">
import { calendarDay } from "@startodel/core";
import type { LinkTarget } from "../../ui-types/nav";
import type { ReviewQueue } from "../../ui-types/review";
/** The Reviews screen: due ReviewCards, an upcoming table of Topic, interval and date, and when Reviews fall due. */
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
const displayDate = useDisplayDate("medium", timeZone);
const isOverdue = (dueAt: string) => calendarDay(new Date(dueAt), timeZone.value) < today.value;
</script>
<template>
  <div class="s-stack" style="--s-gap: var(--s-8)">
    <UiPageHeader :title="$t('nav.reviews')" />
    <UiNotice v-if="loadFailed" tone="danger" :title="$t('review.load')"
      ><template #actions
        ><UiButton @click="$emit('retry')">{{ $t("common.retry") }}</UiButton></template
      ></UiNotice
    >
    <UiSkeletonList v-else-if="!data" variant="cards" />
    <div v-else class="s-split" style="--s-aside: 21rem">
      <div class="s-stack" style="--s-gap: var(--s-8)">
        <section class="s-stack" style="--s-gap: var(--s-3)">
          <UiSectionHeading :title="$t('review.due')" :count="data.due.length" />
          <UiEmptyState v-if="!data.due.length" compact icon="check" :title="$t('review.done')" />
          <UiReviewCard
            v-for="item in data.due"
            :key="item.topicId"
            :title="item.title"
            :box="item.box"
            :level="item.level"
            :overdue="isOverdue(item.dueAt)"
          >
            <template v-if="item.level === 1 && item.hasQuiz" #extra>
              <p>{{ $t("review.levelTwoHint") }}</p>
            </template>
            <template v-else-if="!item.hasQuiz" #extra>
              <UiAgentPrompt
                compact
                :label="$t('review.ask')"
                :text="$t('review.prompt', { title: item.title, id: item.topicId })"
                tool="record_review_result"
              />
            </template>
            <template #actions>
              <UiButton
                v-if="item.hasQuiz"
                variant="primary"
                icon="quiz"
                :to="practiceTo(item.topicId)"
                >{{ $t("review.practice") }}</UiButton
              >
              <UiButton variant="ghost" :to="topicTo(item.topicId)">{{
                $t("topic.lessons")
              }}</UiButton>
            </template>
          </UiReviewCard>
        </section>
        <section class="s-stack" style="--s-gap: var(--s-3)">
          <UiSectionHeading :title="$t('review.upcoming')" :count="data.upcoming.length" />
          <UiEmptyState
            v-if="!data.upcoming.length"
            :title="$t('review.none')"
            compact
            icon="check"
          />
          <UiTable
            v-else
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
        </section>
      </div>
      <aside class="s-stack">
        <UiReviewSchedule :week="week" :boxes="boxes" />
      </aside>
    </div>
  </div>
</template>
