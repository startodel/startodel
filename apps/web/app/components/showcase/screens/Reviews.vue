<script setup lang="ts">
import type { QuizDraft } from "../../../ui-types/quiz";
import { MasteryLevel, practiceVerdict, scheduleReview } from "@startodel/core";
import { samplePracticeQuestions, sampleReviewQueue, screenPath } from "../sample";
const props = defineProps<{ state?: string }>();
const { today } = useReviewSchedule(() => undefined);
const queue = computed(() => {
  const all = sampleReviewQueue(today.value);
  return props.state === "clear" ? { due: [], upcoming: all.upcoming } : all;
});
const { boxes } = useReviewSchedule(() => queue.value);
const localePath = useLocalePath();
const practice = (state: string) => ({ path: localePath(screenPath("reviews")), query: { state } });
const practising = computed(() => props.state === "practice" || props.state === "result");

const topic = sampleReviewQueue(today.value).due[0]!;
const answers = ref<QuizDraft[]>(
  props.state === "result"
    ? [
        { choice: 1, confidence: "sure" },
        { unknown: true },
        { choice: 0 },
        { choice: 2 },
        { choice: 1 },
      ]
    : [{ choice: 1, confidence: "unsure" }, { unknown: true }],
);
const quiz = computed(() => ({
  questions: samplePracticeQuestions.map(({ prompt, options }) => ({ prompt, options })),
  result:
    props.state === "result"
      ? {
          feedback: samplePracticeQuestions.map((q) => ({
            correctIndex: q.correct,
            explanation: q.explanation,
          })),
          perQuestion: samplePracticeQuestions.map((q, i) =>
            answers.value[i]?.unknown ? null : answers.value[i]?.choice === q.correct,
          ),
        }
      : undefined,
}));
const outcome = computed(() => {
  const marks = quiz.value.result?.perQuestion;
  if (!marks) return;
  const correct = marks.filter(Boolean).length;
  const verdict = practiceVerdict(correct, marks.length, marks.filter((m) => m === null).length);
  const mastery = MasteryLevel.parse(topic.level);
  const { box, dueAt } = scheduleReview(topic, verdict, new Date(today.value), mastery);
  return {
    verdict,
    correct,
    total: marks.length,
    box,
    dueAt: dueAt.toISOString(),
    mastery: verdict === "strong" ? Math.max(mastery, 2) : mastery,
  };
});
</script>
<template>
  <ShowcaseApp
    current="reviews"
    :crumbs="
      practising
        ? [{ label: $t('nav.reviews'), to: practice('due') }, { label: $t('review.practice') }]
        : [{ label: $t('nav.reviews') }]
    "
  >
    <UiPractice
      v-if="practising"
      :title="topic.title"
      :question-count="samplePracticeQuestions.length"
      :item="topic"
      :outcome="outcome"
      :boxes="boxes"
      :back-to="practice('due')"
    >
      <UiQuiz
        v-model="answers"
        name="practice"
        v-bind="quiz"
        :submit-label="$t('review.submit')"
        @submit="navigateTo(practice('result'))"
        @retry="navigateTo(practice('practice'))"
      >
        <template #result
          ><UiButton :to="practice('due')" icon="arrow-left">{{
            $t("review.return")
          }}</UiButton></template
        >
      </UiQuiz>
    </UiPractice>
    <UiReviewsOverview
      v-else
      :data="queue"
      :practice-to="() => practice('practice')"
      :topic-to="() => screenPath('track')"
    />
  </ShowcaseApp>
</template>
