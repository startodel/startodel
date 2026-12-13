<script setup lang="ts">
import type { LearnerAnalytics } from "../../ui-types/analytics";
import type { LinkTarget } from "../../ui-types/nav";
defineProps<{ detail: LearnerAnalytics; backTo: LinkTarget }>();
const { t, n, locale } = useI18n();
const { verdictLabel } = useLearningLabels();
const date = useDisplayDate("short");
const assessmentTime = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }),
);
const methods = computed(() => ({
  self: t("analytics.selfAssessment"),
  agent_review: t("analytics.agentReview"),
  test_execution: t("analytics.testExecution"),
}));
const assessment = (value: string | null) =>
  value === "got-it"
    ? t("exerciseWorkbench.gotIt")
    : value === "partly"
      ? t("exerciseWorkbench.partly")
      : value === "not-yet"
        ? t("exerciseWorkbench.notYet")
        : t("common.noData");
</script>
<template>
  <section class="s-stack">
    <div class="s-cluster">
      <UiAvatar :name="detail.learner.handle" :src="detail.learner.avatarUrl" />
      <h2><bdi>@{{ detail.learner.handle }}</bdi></h2>
      <UiButton :to="backTo" icon="arrow-left">{{ t("analytics.cohort") }}</UiButton>
    </div>
    <dl class="s-learner-stats">
      <UiStat
        v-if="detail.learner.leftAt"
        :label="t('analytics.left')"
        :value="date(detail.learner.leftAt)"
      />
      <UiStat
        v-if="detail.learner.revokedAt"
        :label="t('analytics.revoked')"
        :value="date(detail.learner.revokedAt)"
      />
      <UiStat :label="t('analytics.startedAt')" :value="date(detail.learner.startedAt)" />
      <UiStat
        :label="t('analytics.lastActive')"
        :value="detail.learner.lastActiveAt ? date(detail.learner.lastActiveAt) : undefined"
      />
      <UiStat
        :label="t('progress.lessons')"
        :value="
          t('analytics.readOf', {
            read: n(detail.learner.read),
            total: n(detail.learner.lessons),
          })
        "
      />
      <UiStat :label="t('analytics.topicsComplete')" :value="n(detail.learner.topicsComplete)" />
      <UiStat
        v-if="detail.learner.practice.total"
        :label="t('analytics.verifiedPractice')"
        :value="
          t('analytics.readOf', {
            read: n(detail.learner.practice.completed),
            total: n(detail.learner.practice.total),
          })
        "
      />
      <UiStat
        v-if="detail.learner.mastery !== null"
        :label="t('analytics.medianMastery')"
        :value="n(detail.learner.mastery)"
      />
    </dl>
    <UiTable
      v-if="detail.topics.length"
      :caption="t('analytics.masteryByTopic')"
      :rows="detail.topics"
      :row-key="(r) => r.id"
      :columns="[
        { key: 'title', label: t('analytics.stepTopic') },
        { key: 'read', label: t('analytics.progress') },
        { key: 'mastery', label: t('analytics.masteryByTopic') },
        { key: 'practice', label: t('analytics.verifiedPractice') },
      ]"
    >
      <template #cell-read="{ row }">{{
        t("analytics.readOf", { read: n(row.read), total: n(row.lessons) })
      }}</template>
      <template #cell-mastery="{ row }"><UiMasteryRing :level="row.mastery" named /></template>
      <template #cell-practice="{ row }">{{
        row.practice.total
          ? t("analytics.readOf", { read: n(row.practice.completed), total: n(row.practice.total) })
          : t("analytics.noneInTopic")
      }}</template>
    </UiTable>

    <UiSectionHeading :level="3" :title="t('analytics.answers')" :count="detail.answers.length" />
    <UiTable
      :caption="t('analytics.answers')"
      :rows="detail.answers"
      :row-key="(r) => r.id + '/' + r.index"
      :columns="[
        { key: 'lesson', label: t('analytics.stepLesson') },
        { key: 'prompt', label: t('analytics.question') },
        { key: 'chosen', label: t('analytics.chosen') },
        { key: 'correct', label: t('analytics.result') },
        { key: 'reaskCorrect', label: t('review.reask') },
        { key: 'confidence', label: t('analytics.confidence') },
        { key: 'context', label: t('analytics.context') },
      ]"
    >
      <template #cell-prompt="{ row }">{{
        row.prompt ?? t("analytics.questionNumber", { n: n(row.index + 1) })
      }}</template>
      <template #cell-chosen="{ row }">{{
        row.unknown
          ? t("quiz.unknown")
          : (row.chosen ??
            (row.choice === null
              ? t("common.noData")
              : t("analytics.optionNumber", { n: n(row.choice + 1) })))
      }}</template>
      <template #cell-correct="{ row }"
        >{{
          row.correct === null
            ? t("common.noData")
            : row.correct
              ? t("quiz.right")
              : t("quiz.wrong")
        }}
        <UiBadge v-if="row.outdated">{{ t("analytics.outdated") }}</UiBadge></template
      >
      <template #cell-reaskCorrect="{ row }">{{
        row.reaskCorrect === null
          ? t("common.noData")
          : row.reaskCorrect
            ? t("quiz.right")
            : t("quiz.wrong")
      }}</template>
      <template #cell-confidence="{ row }"
        ><UiBadge v-if="row.confidence">{{
          row.confidence === "sure" ? t("quiz.sure") : t("quiz.unsure")
        }}</UiBadge
        ><template v-else>{{ t("common.noData") }}</template></template
      >
      <template #cell-context="{ row }">{{
        row.context === "practice" ? t("analytics.practice") : t("analytics.stepLesson")
      }}</template>
      <template #empty>{{ t("analytics.noResults") }}</template>
    </UiTable>
    <UiSectionHeading
      :level="3"
      :title="t('analytics.exercises')"
      :count="detail.exercises.length"
    />
    <UiCard v-for="e in detail.exercises" :key="e.id">
      <div class="s-stack s-exercise-attempt">
        <strong>{{ e.lesson }} · {{ e.blockId }}</strong>
        <p class="s-answer-text">{{ e.answer }}</p>
        <div class="s-cluster">
          <UiBadge>{{ assessment(e.assessment) }}</UiBadge>
          <UiBadge v-if="e.outdated" icon="clock">{{ t("analytics.outdated") }}</UiBadge>
          <time v-if="e.assessedAt" class="s-label" :datetime="e.assessedAt">{{
            t("analytics.assessedAt", { date: assessmentTime.format(new Date(e.assessedAt)) })
          }}</time>
          <span v-if="e.assessmentMethod" class="s-label">{{ methods[e.assessmentMethod] }}</span>
        </div>
        <div v-if="e.feedback">
          <p class="s-eyebrow">{{ t("analytics.feedback") }}</p>
          <p class="s-answer-text">{{ e.feedback }}</p>
        </div>
        <div v-if="e.evidence">
          <p class="s-eyebrow">{{ t("analytics.evidence") }}</p>
          <p class="s-answer-text">{{ e.evidence }}</p>
        </div>
      </div>
    </UiCard>
    <UiSectionHeading :level="3" :title="t('analytics.grills')" :count="detail.grills.length" />
    <p v-for="g in detail.grills" :key="g.id">
      {{ g.topic }} · {{ g.prompt }}
      <UiBadge>{{ g.verdict ? verdictLabel(g.verdict) : t("common.noData") }}</UiBadge>
    </p>
    <UiSectionHeading :level="3" :title="t('analytics.reviews')" :count="detail.reviews.length" />
    <p v-for="r in detail.reviews" :key="r.id">
      {{ date(r.at) }} · {{ r.topic }}
      <span v-if="r.practiceTotal !== null">
        · {{ t("analytics.practice") }} ·
        {{
          t("quiz.score", { correct: n(r.practiceCorrect ?? 0), total: n(r.practiceTotal) })
        }}</span
      > <UiBadge>{{ verdictLabel(r.verdict) }}</UiBadge>
    </p>
  </section>
</template>
<style scoped>
.s-learner-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
  gap: var(--s-4);
}
.s-learner-stats :deep(.s-stat) {
  grid-row: span 2;
  grid-template-rows: subgrid;
}
.s-learner-stats :deep(.s-stat__value) {
  font-size: var(--s-text-xl);
  line-height: 1.25;
}
.s-exercise-attempt {
  --s-gap: var(--s-3);
}
.s-answer-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
