<script setup lang="ts">
import {
  initialQuizQueue,
  afterQuizAnswer,
  type QuizResponse,
  type PublicQuizQuestion,
} from "@startodel/core";
import type { QuizDraft, QuizCheck } from "../../ui-types/quiz";
import type { PracticeRepeat } from "../../utils/practice-quiz";
const props = defineProps<{
  mode: "lesson" | "practice";
  name: string;
  questions: PublicQuizQuestion[];
  check: (index: number, response: QuizResponse) => Promise<QuizCheck | undefined>;
  busy?: boolean;
  disabled?: boolean;
  error?: string;
}>();
const firstAnswers = defineModel<QuizDraft[]>({ default: () => [] });
const emit = defineEmits<{ finish: [repeats: PracticeRepeat[], lastAnswered: number] }>();
const queue = ref(initialQuizQueue(props.questions.length));
const current = computed(() => queue.value[0]!);
const step = ref(1);
const drafts = ref<QuizDraft[]>([]);
const checked = ref<QuizCheck>();
const checking = ref(false);
const repeats = ref<PracticeRepeat[]>([]);
const wordings = ref<Record<number, NonNullable<QuizCheck["variant"]>>>({});
const progress = useTemplateRef("progress");
const question = computed(() => ({
  ...props.questions[current.value.index]!,
  ...(current.value.reask ? wordings.value[current.value.index] : {}),
}));
const feedback = computed(
  () =>
    checked.value && {
      perQuestion: [checked.value.correct],
      feedback: [
        {
          correctIndex: checked.value.correctIndex,
          explanation: checked.value.explanation,
          optionFeedback: checked.value.optionFeedback,
        },
      ],
    },
);
const nextQueue = computed(() => {
  const check = checked.value;
  return check
    ? afterQuizAnswer(props.mode, queue.value, check.correct, check.variant?.index ?? null)
    : queue.value;
});
let active = true;
onScopeDispose(() => {
  active = false;
});
async function answer(response: QuizResponse) {
  if (checking.value || checked.value || props.disabled) return;
  const { index, reask, variant } = current.value;
  checking.value = true;
  try {
    const check = await props.check(index, response);
    if (!check || !active) return;
    if (reask) repeats.value.push({ index, variant, response });
    else {
      const answers = [...firstAnswers.value];
      answers[index] = response;
      firstAnswers.value = answers;
      if (check.variant) wordings.value[index] = check.variant;
    }
    checked.value = check;
    if (props.mode === "lesson" && !nextQueue.value.length) emit("finish", repeats.value, index);
  } finally {
    checking.value = false;
  }
}
async function advance() {
  if (!checked.value || props.busy || props.disabled) return;
  if (!nextQueue.value.length) return emit("finish", repeats.value, current.value.index);
  queue.value = nextQueue.value;
  step.value++;
  drafts.value = [];
  checked.value = undefined;
  await nextTick();
  progress.value?.focus();
}
</script>
<template>
  <div v-if="current" class="s-stack">
    <p ref="progress" tabindex="-1" aria-live="polite" class="s-label">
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
      :name="name"
      :start-at="step"
      :questions="[question]"
      :result="feedback"
      :busy="checking"
      :disabled="disabled"
      :error="error"
      @submit="answer"
    >
      <template #continue>
        <UiButton
          v-if="nextQueue.length || mode === 'practice'"
          variant="primary"
          :disabled="disabled"
          :loading="busy"
          @click="advance"
          >{{ nextQueue.length ? $t("review.nextQuestion") : $t("review.submit") }}</UiButton
        >
        <UiPending v-else-if="busy" :label="$t('ui.loading')" />
        <UiButton v-else-if="error && !disabled" @click="advance">{{
          $t("common.retry")
        }}</UiButton>
      </template>
    </UiQuiz>
  </div>
</template>
