<script setup lang="ts">
import {
  initialPracticeQueue,
  afterPracticeAnswer,
  type QuestionVariant,
  type QuizResponse,
} from "@startodel/core";
import type { QuizDraft } from "../../ui-types/quiz";
import {
  practiceQuizProps,
  practiceResponse,
  type BlockResult,
  type PracticeCheck,
  type PracticeQuestion,
  type PracticeRepeat,
} from "../../utils/practice-quiz";
const props = defineProps<{
  questions: PracticeQuestion[];
  results?: BlockResult[];
  check: (q: PracticeQuestion, response: QuizResponse) => Promise<PracticeCheck | undefined>;
  busy?: boolean;
  disabled?: boolean;
}>();
const firstAnswers = defineModel<QuizDraft[]>({ required: true });
const emit = defineEmits<{ finish: [repeats: PracticeRepeat[]]; retry: [] }>();
const queue = ref(initialPracticeQueue(props.questions.length));
const current = computed(() => queue.value[0]!);
const step = ref(1);
const drafts = ref<QuizDraft[]>([]);
const checked = ref<PracticeCheck>();
const checking = ref(false);
const repeats = ref<PracticeRepeat[]>([]);
const wordings = ref<Record<number, QuestionVariant>>({});
const progress = useTemplateRef("progress");
const countArgs = useCountArgs();
const quiz = computed(() => practiceQuizProps(props.questions, props.results));
const question = computed(() => ({
  ...quiz.value.questions[current.value.index]!,
  ...(current.value.reask ? wordings.value[current.value.index] : {}),
}));
const feedback = computed(
  () =>
    checked.value && {
      perQuestion: [checked.value.correct],
      feedback: [
        {
          correctIndex: props.questions[current.value.index]!.optionOrder.indexOf(
            checked.value.correctIndex,
          ),
          explanation: checked.value.explanation,
        },
      ],
    },
);
const nextQueue = computed(() => {
  const check = checked.value;
  return check
    ? afterPracticeAnswer(queue.value, check.correct, check.variant?.index ?? null)
    : queue.value;
});
const outcomes = computed(() => {
  const blocks = new Map(props.results?.map((b) => [b.lessonId + "/" + b.blockId, b.reasks]));
  return props.questions.map((q) =>
    blocks.get(q.lessonId + "/" + q.blockId)?.find((r) => r.questionIndex === q.index),
  );
});
async function answer() {
  if (checking.value || checked.value || props.disabled) return;
  const { index, reask, variant } = current.value;
  const q = props.questions[index]!;
  const response = practiceResponse(q, drafts.value[0]);
  checking.value = true;
  try {
    const check = await props.check(q, response);
    if (!check) return;
    if (reask) repeats.value.push({ index, variant, response });
    else {
      firstAnswers.value[index] = drafts.value[0]!;
      if (check.variant) {
        const { prompt, code } = check.variant;
        wordings.value[index] = { ...(prompt && { prompt }), ...(code && { code }) };
      }
    }
    checked.value = check;
    await nextTick();
    progress.value?.focus();
  } finally {
    checking.value = false;
  }
}
async function advance() {
  if (!checked.value || props.busy || props.disabled) return;
  if (!nextQueue.value.length) return emit("finish", repeats.value);
  queue.value = nextQueue.value;
  step.value++;
  drafts.value = [];
  checked.value = undefined;
  await nextTick();
  progress.value?.focus();
}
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
  <div v-else-if="current" class="s-stack">
    <p
      ref="progress"
      tabindex="-1"
      aria-live="polite"
      :aria-describedby="checked ? 'practice-feedback-0' : undefined"
      class="s-label"
    >
      {{
        $t("review.step", {
          step: $n(step),
          total: $n(step + nextQueue.length - (checked ? 0 : 1)),
        })
      }}
      <UiBadge v-if="current.reask">{{ $t("review.reask") }}</UiBadge>
    </p>
    <UiQuiz
      :key="step"
      v-model="drafts"
      name="practice"
      :start-at="step"
      :questions="[question]"
      :result="feedback"
      :busy="checking"
      :disabled="disabled"
      :submit-label="$t('review.checkAnswer')"
      @submit="answer"
    >
      <template #continue
        ><UiButton variant="primary" :disabled="disabled" :loading="busy" @click="advance">{{
          nextQueue.length ? $t("review.nextQuestion") : $t("review.submit")
        }}</UiButton></template
      >
    </UiQuiz>
  </div>
</template>
