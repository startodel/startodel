<script setup lang="ts">
import { checkQuizResponse, type QuizResponse } from "@startodel/core";
import type { QuizDraft, QuizResult } from "../../../ui-types/quiz";

const applied = defineModel<boolean>("applied", { required: true });
const { level } = useLandingSample(applied);
const { t } = useI18n();
const endpoint = usePublicOrigin().value + "/mcp";
const copied = ref(false);
const answers = ref<QuizDraft[]>([]);
const result = ref<QuizResult>();
const question = computed(() => ({
  prompt: t("home.quiz.prompt"),
  options: [t("home.quiz.again"), t("home.quiz.wait"), t("home.quiz.close")],
  correctIndex: 1,
  explanation: t("home.quiz.feedback"),
}));
function submit(response: QuizResponse) {
  const check = checkQuizResponse(question.value, response);
  result.value = { perQuestion: [check.correct], feedback: [check] };
  if (check.correct) applied.value = true;
}
function retry() {
  result.value = undefined;
  answers.value = [];
}
</script>
<template>
  <UiChapter
    id="steps"
    :index="3"
    :kicker="$t('story.steps.kicker')"
    :title="$t('story.steps.title')"
  >
    <UiExhibit tag="03.1" :title="$t('agent.connect')" :text="$t('story.steps.connect')">
      <UiSteps :label="$t('agent.steps')">
        <UiStep :title="$t('agent.copyUrl')" :done="copied">
          <UiCopyField
            multiline
            :label="$t('agent.url')"
            :value="endpoint"
            @copied="copied = true"
          />
        </UiStep>
        <UiStep :title="$t('story.steps.allow')" />
        <UiStep :title="$t('story.steps.ask')">
          <UiAgentPrompt compact :text="$t('story.steps.prompt')" />
        </UiStep>
      </UiSteps>
    </UiExhibit>
    <UiLandingGraph tag="03.2" :applied="applied" />
    <UiExhibit
      id="lesson"
      tag="03.3"
      :title="$t('home.lesson.sample')"
      :text="$t('story.steps.lesson')"
    >
      <div class="s-stack">
        <UiLessonBlock :index="1" :kind="$t('block.theory')" icon="lesson">
          <UiProse :markdown="$t('home.lesson.theoryText')" />
        </UiLessonBlock>
        <UiLessonBlock :index="2" :kind="$t('block.quiz')" icon="quiz">
          <UiQuiz
            v-model="answers"
            name="story-streams"
            :questions="[question]"
            :result="result"
            @submit="submit"
            @retry="retry"
          />
        </UiLessonBlock>
      </div>
    </UiExhibit>
    <UiExhibit
      id="review"
      tag="03.4"
      :title="$t('story.steps.review')"
      :text="$t('story.steps.grill')"
      :status="applied ? $t('home.mastery.raised') : $t('home.mastery.beforeQuiz')"
      :live="applied"
    >
      <div class="s-stack">
        <UiMasteryScale :current="level" :mark="$t('home.board.pressure')" />
        <UiLeitnerRack :counts="[1, 1, 0, 0, 0]" :current="0" compact />
      </div>
    </UiExhibit>
  </UiChapter>
</template>
