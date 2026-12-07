<script setup lang="ts">
import type { PublicQuizQuestion } from "@startodel/core";
import { lessonQuizPassed, quizScore, type QuizDraft, type QuizResult } from "../../ui-types/quiz";

const props = defineProps<{
  questions: PublicQuizQuestion[];
  answers?: QuizDraft[];
  result: QuizResult;
  disabled?: boolean;
  focusScore?: boolean;
}>();
defineEmits<{ retry: [] }>();
const score = computed(() => quizScore(props.result));
const heading = useTemplateRef("heading");
onMounted(() => {
  if (props.focusScore && props.result.perQuestion) heading.value?.focus();
});
const rows = computed(() =>
  props.result.perQuestion?.map((correct, i) => {
    const question = props.questions[i]!;
    const answer = props.answers?.[i];
    const feedback = props.result.feedback?.[i];
    return {
      question,
      correct,
      chosen: answer?.choice === undefined ? undefined : question.options[answer.choice],
      correctOption: feedback && question.options[feedback.correctIndex],
      explanation: feedback?.explanation,
      confidence: props.result.questionResults?.[i]?.confidence ?? answer?.confidence,
    };
  }),
);
</script>
<template>
  <section class="quiz-result">
    <h3 ref="heading" tabindex="-1" class="s-subtitle">
      {{ lessonQuizPassed(result) ? $t("quiz.passedScore", score) : $t("quiz.failedScore", score) }}
    </h3>
    <ol v-if="rows" class="quiz-result__rows" role="list">
      <li v-for="(row, i) in rows" :key="i">
        <details :open="!row.correct || i === rows.length - 1">
          <summary class="quiz-result__summary">
            <span class="s-label">{{ String(i + 1).padStart(2, "0") }}</span>
            <UiInline class="s-read" :text="row.question.prompt" />
            <UiBadge
              :tone="row.correct === null ? 'neutral' : row.correct ? 'verdigris' : 'oxide'"
              :icon="row.correct === null ? 'info' : row.correct ? 'check' : 'x'"
              >{{
                row.correct === null
                  ? $t("quiz.unknown")
                  : row.correct
                    ? $t("quiz.right")
                    : $t("quiz.wrong")
              }}</UiBadge
            >
            <UiIcon class="quiz-result__caret" name="chevron-right" :size="14" />
          </summary>
          <div class="quiz-result__detail">
            <UiCodeBlock
              v-if="row.question.code"
              :language="row.question.code.language"
              :code="row.question.code.source"
            />
            <dl class="quiz-result__answers">
              <template v-if="!row.correct">
                <dt>{{ $t("quiz.yours") }}</dt>
                <dd><UiInline :text="row.chosen ?? $t('quiz.unknown')" /></dd>
              </template>
              <template v-if="row.correctOption !== undefined">
                <dt>{{ $t("quiz.correctAnswer") }}</dt>
                <dd><UiInline :text="row.correctOption" /></dd>
              </template>
            </dl>
            <UiBadge v-if="row.confidence">{{
              row.confidence === "sure" ? $t("quiz.sure") : $t("quiz.unsure")
            }}</UiBadge>
            <UiProse v-if="row.explanation" :markdown="row.explanation" size="sm" />
          </div>
        </details>
      </li>
    </ol>
    <div class="s-cluster">
      <UiButton variant="secondary" icon="review" :disabled="disabled" @click="$emit('retry')">{{
        $t("quiz.retry")
      }}</UiButton>
      <slot />
    </div>
  </section>
</template>
<style scoped>
.quiz-result {
  container: quiz-result / inline-size;
  display: grid;
  gap: var(--s-4);
  padding: var(--s-5);
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
}
.quiz-result__rows > li {
  border-top: 1px solid var(--s-line);
}
.quiz-result__rows > li:last-child {
  border-bottom: 1px solid var(--s-line);
}
.quiz-result__summary {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: var(--s-2);
  padding-block: var(--s-3);
  list-style: none;
  cursor: pointer;
}
.quiz-result__summary::-webkit-details-marker {
  display: none;
}
.quiz-result__summary:hover .s-read {
  text-decoration: underline;
}
details[open] > summary .quiz-result__caret {
  rotate: 90deg;
}
.quiz-result__detail {
  display: grid;
  gap: var(--s-3);
  padding-bottom: var(--s-4);
}
.quiz-result__detail > .s-badge {
  justify-self: start;
}
.quiz-result__answers {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--s-1) var(--s-3);
  font-size: var(--s-text-sm);
}
.quiz-result__answers dt {
  color: var(--s-ink-2);
}
@container quiz-result (max-width: 28rem) {
  .quiz-result__summary {
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: baseline;
  }
  .quiz-result__summary > .s-badge {
    grid-column: 2;
    justify-self: start;
  }
  .quiz-result__caret {
    grid-column: 3;
    grid-row: 1;
  }
}
</style>
