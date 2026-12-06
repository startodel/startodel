<script setup lang="ts">
import type { QuizResponse } from "@startodel/core";
import type { QuizDraft, QuizCheck } from "../../ui-types/quiz";
import {
  practiceQuizProps,
  practiceResponse,
  type BlockResult,
  type PracticeQuestion,
  type PracticeRepeat,
} from "../../utils/practice-quiz";
const props = defineProps<{
  questions: PracticeQuestion[];
  results?: BlockResult[];
  check: (q: PracticeQuestion, response: QuizResponse) => Promise<QuizCheck | undefined>;
  busy?: boolean;
  disabled?: boolean;
}>();
const firstAnswers = defineModel<QuizDraft[]>({ required: true });
const emit = defineEmits<{ finish: [repeats: PracticeRepeat[]]; retry: [] }>();
const countArgs = useCountArgs();
const quiz = computed(() => practiceQuizProps(props.questions, props.results));
async function check(index: number, response: QuizResponse) {
  const q = props.questions[index]!;
  const result = await props.check(q, practiceResponse(q, response));
  if (result) return { ...result, correctIndex: q.optionOrder.indexOf(result.correctIndex) };
}
const outcomes = computed(() => {
  const blocks = new Map(props.results?.map((b) => [b.lessonId + "/" + b.blockId, b.reasks]));
  return props.questions.map((q) =>
    blocks.get(q.lessonId + "/" + q.blockId)?.find((r) => r.questionIndex === q.index),
  );
});
</script>
<template>
  <div v-if="results" class="s-stack">
    <p role="status" class="s-label">
      {{ $t("review.fixed", countArgs(outcomes.filter((r) => r?.correct).length)) }}
    </p>
    <UiQuiz v-model="firstAnswers" name="practice-result" v-bind="quiz" @retry="$emit('retry')">
      <template #after-question="{ index }"
        ><UiBadge v-if="outcomes[index]">{{
          outcomes[index]?.correct ? $t("review.reaskRight") : $t("review.reaskMissed")
        }}</UiBadge></template
      >
      <template #result><slot name="result" /></template>
    </UiQuiz>
  </div>
  <UiQuizSession
    v-else
    v-model="firstAnswers"
    mode="practice"
    name="practice"
    :questions="quiz.questions"
    :check="check"
    :busy="busy"
    :disabled="disabled"
    @finish="emit('finish', $event)"
  />
</template>
