<script setup lang="ts">
import type { BlockResult, PracticeQuestion, PracticeRepeat } from "../../../utils/practice-quiz";
import type { QuizDraft } from "../../../ui-types/quiz";
import { type QuizResponse, MasteryLevel, practiceVerdict, scheduleReview } from "@startodel/core";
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
        { choice: 0, confidence: "sure" },
        { choice: 1 },
        { unknown: true },
        { choice: 2 },
        { choice: 1 },
      ]
    : [],
);
const questions = samplePracticeQuestions.map((q, index) => ({
  ...q,
  lessonId: "jobs",
  blockId: "tasks",
  index,
  optionOrder: q.options.map((_, j) => j),
}));
const repeats = ref<PracticeRepeat[]>(
  props.state === "result"
    ? [
        { index: 0, variant: 0, response: { choice: 1 } },
        { index: 2, variant: null, response: { unknown: true } },
      ]
    : [],
);
const completed = ref(props.state === "result");
const run = ref(0);
function check(q: PracticeQuestion, response: QuizResponse) {
  const item = questions[q.index]!;
  const correct = "choice" in response ? response.choice === item.correct : null;
  return Promise.resolve({
    correct,
    correctIndex: item.correct,
    explanation: item.explanation,
    variant: !correct && item.variants?.[0] ? { index: 0, ...item.variants[0] } : null,
  });
}
function finish(items: PracticeRepeat[]) {
  repeats.value = items;
  completed.value = true;
}
function retry() {
  answers.value = [];
  repeats.value = [];
  completed.value = false;
  run.value++;
}
const results = computed<BlockResult[] | undefined>(() =>
  completed.value
    ? [
        {
          lessonId: "jobs",
          blockId: "tasks",
          perQuestion: questions.map((q, i) =>
            answers.value[i]?.unknown ? null : answers.value[i]?.choice === q.correct,
          ),
          questionResults: answers.value,
          feedback: questions.map((q) => ({ correctIndex: q.correct, explanation: q.explanation })),
          reasks: repeats.value.map((r) => ({
            questionIndex: r.index,
            correct: "choice" in r.response && r.response.choice === questions[r.index]!.correct,
          })),
        },
      ]
    : undefined,
);
const outcome = computed(() => {
  const marks = results.value?.[0]?.perQuestion;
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
      <UiPracticeQuiz
        :key="run"
        v-model="answers"
        :questions="questions"
        :results="results"
        :check="check"
        @finish="finish"
        @retry="retry"
      >
        <template #result
          ><UiButton :to="practice('due')" icon="arrow-left">{{
            $t("review.return")
          }}</UiButton></template
        >
      </UiPracticeQuiz>
    </UiPractice>
    <UiReviewsOverview
      v-else
      :data="queue"
      :practice-to="() => practice('practice')"
      :topic-to="() => screenPath('track')"
    />
  </ShowcaseApp>
</template>
