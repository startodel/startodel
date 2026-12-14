<script setup lang="ts">
import type { PublicQuizQuestion } from "@startodel/core";
import { lessonQuizPassed, quizScore, type QuizDraft, type QuizResult } from "../../ui-types/quiz";

const props = defineProps<{
  questions: PublicQuizQuestion[];
  answers?: QuizDraft[];
  result: QuizResult;
  disabled?: boolean;
  /** Present only immediately after a submission, never on a saved Attempt. */
  lastAnswered?: number;
}>();
defineEmits<{ retry: [] }>();
const id = useId();
const passed = computed(() => lessonQuizPassed(props.result));
const score = computed(() => quizScore(props.result));
const rows = computed(() =>
  props.questions.map((question, i) => {
    const correct = props.result.perQuestion?.[i];
    const answer = props.answers?.[i];
    const feedback = props.result.feedback?.[i];
    const confidence = props.result.questionResults?.[i]?.confidence ?? answer?.confidence;
    return {
      question,
      answer,
      correct,
      collapsible: correct !== undefined && (correct || passed.value),
      judged:
        correct === undefined
          ? undefined
          : {
              perQuestion: [correct],
              feedback: feedback && [feedback],
            },
      confidence,
      explanation: feedback?.explanation,
    };
  }),
);
</script>
<template>
  <section class="quiz-result s-stack">
    <h3 class="s-label">
      {{ passed ? $t("quiz.passedScore", score) : $t("quiz.failedScore", score) }}
    </h3>
    <div class="quiz-result__rows">
      <component
        :is="row.collapsible ? 'details' : 'div'"
        v-for="(row, i) in rows"
        :key="i"
        :open="(row.collapsible && i === lastAnswered) || undefined"
        class="quiz-result__row"
      >
        <component
          :is="row.collapsible ? 'summary' : 'p'"
          v-if="row.collapsible || !row.judged"
          class="quiz-result__prompt"
        >
          <span class="quiz-result__number">{{ String(i + 1).padStart(2, "0") }}</span>
          <UiInline
            :id="id + '-prompt-' + i"
            class="quiz-result__text"
            :lang="row.question.lang"
            :text="row.question.prompt"
          />
          <template v-if="row.collapsible">
            <UiIcon
              v-if="row.correct"
              class="quiz-result__right"
              name="check"
              :size="15"
              :label="$t('quiz.right')"
            />
            <UiIcon
              v-else-if="row.correct === null"
              name="info"
              :size="15"
              :label="$t('quiz.unknown')"
            />
            <UiIcon
              v-else
              class="quiz-result__wrong"
              name="x"
              :size="15"
              :label="$t('quiz.wrong')"
            />
            <UiIcon class="quiz-result__caret" name="chevron-right" :size="14" />
          </template>
        </component>
        <UiQuiz
          v-if="row.judged"
          :questions="[row.question]"
          :name="id + '-question-' + i"
          :start-at="i + 1"
          :prompt-id="row.collapsible ? id + '-prompt-' + i : undefined"
          :model-value="row.answer ? [row.answer] : []"
          :result="row.judged"
          :fresh-feedback="i === lastAnswered"
        >
          <template #review-note="{ explanationId }">
            <div v-if="row.confidence || row.explanation" class="quiz-result__note">
              <span v-if="row.confidence">{{
                row.confidence === "sure" ? $t("quiz.sure") : $t("quiz.unsure")
              }}</span>
              <span v-if="row.confidence && row.explanation" aria-hidden="true"> · </span>
              <UiProse
                v-if="row.explanation"
                :id="explanationId"
                :lang="row.question.explanationLang ?? row.question.lang"
                :markdown="row.explanation"
              />
            </div>
          </template>
        </UiQuiz>
      </component>
    </div>
    <div class="s-cluster">
      <UiButton
        variant="secondary"
        size="md"
        icon="review"
        :disabled="disabled"
        @click="$emit('retry')"
        >{{ $t("quiz.retry") }}</UiButton
      >
      <slot />
    </div>
  </section>
</template>
<style scoped>
.quiz-result {
  --s-gap: var(--s-4);
  min-width: 0;
}
.quiz-result__rows {
  min-width: 0;
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
}
.quiz-result__rows .quiz-result__row > .s-quiz {
  margin: 0 var(--s-5);
  padding-block: var(--s-4);
}
.quiz-result__row[open] > .s-quiz {
  padding-top: 0;
}
.quiz-result__row + .quiz-result__row {
  border-top: 1px solid var(--s-line);
}
.quiz-result__prompt {
  display: flex;
  align-items: baseline;
  gap: var(--s-3);
  padding: var(--s-4) var(--s-5);
  list-style: none;
  font: 500 var(--s-text-lg) / 1.45 var(--s-font-read);
}
summary.quiz-result__prompt {
  cursor: pointer;
}
.quiz-result__prompt::-webkit-details-marker {
  display: none;
}
.quiz-result__number {
  flex: none;
  font: 500 var(--s-text-xs) / 1 var(--s-font-mono);
  color: var(--s-stone);
}
.quiz-result__text {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
summary:hover .quiz-result__text {
  text-decoration: underline;
}
.quiz-result__prompt > .s-icon {
  align-self: flex-start;
  margin-top: var(--s-1);
}
.quiz-result__right {
  color: var(--s-sage);
}
.quiz-result__wrong {
  color: var(--s-oxide);
}
.quiz-result__caret {
  color: var(--s-muted);
  margin-inline-start: calc(-1 * var(--s-2));
}
details[open] .quiz-result__caret {
  rotate: 90deg;
}
details[open] > .quiz-result__prompt {
  padding-bottom: var(--s-3);
}
.quiz-result__note {
  color: var(--s-muted);
  font-size: var(--s-text-sm);
  text-wrap: pretty;
  overflow-wrap: anywhere;
}
.quiz-result__note > .s-prose {
  display: inline;
  font: inherit;
  color: inherit;
}
.quiz-result__note :deep(.s-prose > p:first-child) {
  display: inline;
}
@container s-main (max-width: 34rem) {
  .quiz-result__rows .quiz-result__row > .s-quiz {
    margin-inline: var(--s-3);
  }
  .quiz-result__prompt {
    padding: var(--s-3);
    gap: var(--s-2);
    font-size: var(--s-text-md);
  }
  .quiz-result__caret {
    margin-inline-start: calc(-1 * var(--s-1));
  }
}
</style>
