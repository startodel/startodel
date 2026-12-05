<script setup lang="ts">
import type { LearnerAnalytics } from "../../ui-types/analytics";
import type { LinkTarget } from "../../ui-types/nav";
defineProps<{ detail: LearnerAnalytics; backTo: LinkTarget }>();
const { t, n } = useI18n();
const { verdictLabel } = useLearningLabels();
const date = useDisplayDate("short");
const assessment = (value: string | null) =>
  value === "got-it"
    ? t("exerciseWorkbench.gotIt")
    : value === "partly"
      ? t("exerciseWorkbench.partly")
      : value === "not-yet"
        ? t("exerciseWorkbench.notYet")
        : "—";
</script>
<template>
  <section class="s-stack">
    <UiSectionHeading :title="t('analytics.title')"
      ><UiButton :to="backTo" icon="arrow-left">{{
        t("analytics.cohort")
      }}</UiButton></UiSectionHeading
    >
    <div class="s-cluster">
      <UiAvatar :name="detail.learner.handle" :src="detail.learner.avatarUrl" />
      <h2><bdi>@{{ detail.learner.handle }}</bdi></h2>
    </div>
    <dl class="s-cluster">
      <UiStat :label="t('analytics.forkedAt')" :value="date(detail.learner.forkedAt)" />
      <UiStat
        :label="t('analytics.lastActive')"
        :value="detail.learner.lastActiveAt ? date(detail.learner.lastActiveAt) : '—'"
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
      ]"
    >
      <template #cell-read="{ row }">{{
        t("analytics.readOf", { read: n(row.read), total: n(row.lessons) })
      }}</template>
      <template #cell-mastery="{ row }"><UiMastery :level="row.mastery" show="full" /></template>
    </UiTable>
    <p v-if="!detail.learner.mapped">{{ t("analytics.noMapping") }}</p>
    <template v-else>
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
          { key: 'confidence', label: t('quiz.confidence') },
          { key: 'reasoning', label: t('quiz.reasoning') },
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
              (row.choice === null ? "—" : t("analytics.optionNumber", { n: n(row.choice + 1) })))
        }}</template>
        <template #cell-correct="{ row }"
          >{{ row.correct === null ? "—" : row.correct ? t("quiz.right") : t("quiz.wrong") }}
          <UiBadge v-if="row.outdated">{{ t("analytics.outdated") }}</UiBadge></template
        >
        <template #cell-confidence="{ row }"
          ><UiBadge v-if="row.confidence">{{
            row.confidence === "sure" ? t("quiz.sure") : t("quiz.unsure")
          }}</UiBadge
          ><template v-else>—</template></template
        >
        <template #cell-reasoning="{ row }"
          ><UiClampedDescription v-if="row.reasoning" :text="row.reasoning" /><template v-else
            >—</template
          ></template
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
      <UiCard v-for="e in detail.exercises" :key="e.id"
        ><strong>{{ e.lesson }} · {{ e.blockId }}</strong>
        <p class="s-answer-text">{{ e.answer }}</p>
        <UiBadge>{{ assessment(e.assessment) }}</UiBadge></UiCard
      >
      <UiSectionHeading :level="3" :title="t('analytics.grills')" :count="detail.grills.length" />
      <p v-for="g in detail.grills" :key="g.id">
        {{ g.topic }} · {{ g.prompt }}
        <UiBadge>{{ g.verdict ? verdictLabel(g.verdict) : "—" }}</UiBadge>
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
      <UiSectionHeading :level="3" :title="t('analytics.changes')" :count="detail.changes.length" />
      <article v-for="l in detail.changes" :key="l.id" class="s-stack">
        <h3>
          {{ l.title }}
          <UiBadge>{{ l.added ? t("analytics.added") : t("analytics.edited") }}</UiBadge>
        </h3>
        <UiLessonDiff
          language="json"
          :before="l.before"
          :after="l.after"
          :before-title="t('analytics.original')"
          :after-title="t('analytics.learnerCopy')"
        />
      </article>
    </template>
  </section>
</template>
<style scoped>
.s-answer-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
