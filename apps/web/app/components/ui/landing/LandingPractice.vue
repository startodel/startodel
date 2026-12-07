<script setup lang="ts">
import { lessonQuizPassed, type QuizDraft } from "../../../ui-types/quiz";
defineProps<{ tag: string; applied: boolean }>();
const emit = defineEmits<{ apply: [] }>();
const { t } = useI18n();
const answers = ref<QuizDraft[]>([]);
const submitted = ref(false);
const questions = computed(() => [
  {
    prompt: t("home.quiz.prompt"),
    options: [t("home.quiz.again"), t("home.quiz.wait"), t("home.quiz.close")],
  },
]);
const result = computed(() =>
  submitted.value
    ? {
        perQuestion: [answers.value[0]?.unknown ? null : answers.value[0]?.choice === 1],
        feedback: [{ correctIndex: 1, explanation: t("home.quiz.feedback") }],
      }
    : undefined,
);
const passed = computed(() => lessonQuizPassed(result.value));
function submit() {
  submitted.value = true;
  if (passed.value) emit("apply");
}
function retry() {
  answers.value = [];
  submitted.value = false;
}
</script>
<template>
  <UiExhibit
    id="practice"
    :tag="tag"
    :live="applied"
    :title="$t('home.practice.title')"
    :text="$t('home.practice.text')"
  >
    <template #note>
      <ul
        class="s-cluster s-home-practice__kinds"
        role="list"
        :aria-label="$t('home.practice.kinds')"
      >
        <li>
          <UiChip><UiIcon name="code" :size="14" />{{ $t("home.practice.write") }}</UiChip>
        </li>
        <li>
          <UiChip><UiIcon name="terminal" :size="14" />{{ $t("home.practice.predict") }}</UiChip>
        </li>
        <li>
          <UiChip><UiIcon name="comment" :size="14" />{{ $t("home.practice.explain") }}</UiChip>
        </li>
      </ul>
    </template>
    <UiQuiz
      v-model="answers"
      name="home-quiz"
      :questions="questions"
      :result="result"
      lesson-attempt
      @submit="submit"
      @retry="retry"
    >
      <template v-if="passed" #result>
        <a class="s-link" href="#mastery">{{ $t("home.practice.next") }}</a>
      </template>
    </UiQuiz>
  </UiExhibit>
</template>
<style scoped>
.s-home-practice__kinds {
  gap: var(--s-2);
}
</style>
