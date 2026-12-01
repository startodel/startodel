<script setup lang="ts">
import { useLessonBlockSamples } from "../../showcase/lesson-block-samples";
const { t } = useI18n();
const samples = useLessonBlockSamples();
const quizName = useId();
const answers = ref<(number | undefined)[]>([]);
const submitted = ref(false);
const question = computed(() => ({
  prompt: t("home.lesson.prompt"),
  options: [
    t("home.lesson.optionWait"),
    t("home.lesson.optionReject"),
    t("home.lesson.optionCancel"),
  ],
}));
const result = computed(() =>
  submitted.value
    ? {
        perQuestion: [answers.value[0] === 1],
        feedback: [{ correctIndex: 1, explanation: t("home.lesson.feedback") }],
      }
    : undefined,
);
function retry() {
  answers.value = [];
  submitted.value = false;
}
</script>
<template>
  <UiLandingBand id="lesson" :title="$t('home.lesson.title')" wide>
    <template #intro><p>{{ $t("home.lesson.intro") }}</p></template>
    <UiLessonBlock class="comparison" :index="1" :kind="$t('block.comparison')" icon="diff">
      <UiLessonComparison language="typescript" v-bind="samples.diff.refactor" />
    </UiLessonBlock>
    <UiLessonBlock :index="2" :kind="$t('block.diagram')" icon="diagram">
      <UiMermaidDiagram
        :title="samples.diagram.lifecycle.title"
        :caption="samples.diagram.lifecycle.description"
        :source="samples.diagram.lifecycle.source"
      />
    </UiLessonBlock>
    <UiLessonBlock :index="3" :kind="$t('block.quiz')" icon="quiz">
      <UiQuiz
        v-model="answers"
        :name="quizName"
        :questions="[question]"
        :result="result"
        @submit="submitted = true"
        @retry="retry"
      />
    </UiLessonBlock>
  </UiLandingBand>
</template>
<style scoped>
.comparison {
  --s-read-measure: 100%;
}
</style>
