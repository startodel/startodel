<script setup lang="ts">
import type { DropOffItem, TrackAnalytics } from "../../ui-types/analytics";
import { usePercent } from "../../ui-types/analytics";
import type { LinkTarget } from "../../ui-types/nav";
const props = defineProps<{ data: TrackAnalytics; learnerTo: (forkId: string) => LinkTarget }>();
const { t, n } = useI18n();
const countArgs = useCountArgs();
const percent = usePercent();
const rows = computed(() => props.data.learners.map((l) => ({ ...l, to: props.learnerTo(l.id) })));
const key = (q: TrackAnalytics["questions"][number]) => [q.lessonId, q.blockId, q.index].join("/");
const weak = computed<DropOffItem[]>(() => {
  const topics = props.data.topics;
  const topicNumbers = new Map(topics.map((topic, i) => [topic.id, i + 1]));
  const losses = topics.flatMap<DropOffItem>((topic, i) => {
    const previous = topics[i - 1];
    if (!previous || previous.learners <= topic.learners) return [];
    return [
      {
        id: topic.id,
        ref: { topic: i + 1 },
        title: topic.title,
        signals: [{ type: "dropoff", value: 1 - topic.learners / previous.learners }],
        reading: t("analytics.fewerReached", {
          ...countArgs(previous.learners - topic.learners),
          previous: previous.title,
        }),
      },
    ];
  });
  const errors = props.data.questions
    .filter((q) => q.correct < q.firstAttempts)
    .sort((a, b) => a.correct / a.firstAttempts - b.correct / b.firstAttempts)
    .map<DropOffItem>((q) => ({
      id: key(q),
      ref: { topic: topicNumbers.get(q.topicId)! },
      title: q.prompt,
      signals: [{ type: "accuracy", value: q.correct / q.firstAttempts }],
      reading: t("analytics.commonWrong", { option: q.wrongOption }),
    }));
  return [...losses, ...errors];
});
</script>
<template>
  <section class="s-stack">
    <UiSectionHeading :title="t('analytics.title')" />
    <UiLearnerCounts :counts="data.counts" />
    <UiSectionHeading :level="3" :title="t('analytics.cohort')" />
    <UiLearnerTable :learners="rows" />
    <template v-if="data.counts.forks">
      <UiSectionHeading :level="3" :title="t('analytics.funnel')" />
      <UiLearnerFunnel :steps="data.topics" />
      <template v-if="data.learners.some((l) => l.mapped)">
        <UiSectionHeading :level="3" :title="t('analytics.masteryByTopic')" />
        <UiMasteryStats :topics="data.topics" />
        <UiSectionHeading :level="3" :title="t('analytics.firstAccuracy')" />
        <p v-if="data.outdated">{{ t("analytics.outdatedCount", countArgs(data.outdated)) }}</p>
        <UiTable
          :columns="[
            { key: 'prompt', label: t('analytics.question') },
            { key: 'score', label: t('analytics.firstAccuracy') },
            { key: 'wrongOption', label: t('analytics.wrongOption') },
            { key: 'outdated', label: t('analytics.outdated') },
          ]"
          :rows="data.questions"
          :row-key="key"
          :caption="t('analytics.firstAccuracy')"
        >
          <template #cell-score="{ row }">{{
            row.firstAttempts
              ? percent(row.correct / row.firstAttempts) +
                " (" +
                n(row.correct) +
                "/" +
                n(row.firstAttempts) +
                ")"
              : "—"
          }}</template>
          <template #cell-wrongOption="{ row }">{{ row.wrongOption ?? "—" }}</template>
          <template #empty>{{ t("analytics.noResults") }}</template>
        </UiTable>
        <UiDropOffList :items="weak" />
      </template>
    </template>
  </section>
</template>
