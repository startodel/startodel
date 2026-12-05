<script setup lang="ts">
import type { PublicQuizQuestion } from "@startodel/core";
import type { QuizDraft, QuizResult } from "../../ui-types/quiz";
const props = withDefaults(
  defineProps<{
    questions: PublicQuizQuestion[];
    /** Set after submission. While it is set the options are locked. */
    result?: QuizResult;
    readOnly?: boolean;
    /** What a reader has to do to answer a read-only Quiz. Defaults to creating a Fork. */
    readOnlyNote?: string;
    disabled?: boolean;
    busy?: boolean;
    /** Shown when the answers could not be recorded. */
    error?: string;
    /** A unique prefix for input names when several quizzes share a page. */
    name: string;
    submitLabel?: string;
    /** Number questions from this value. A Practice Quiz spans several Lessons. */
    startAt?: number;
  }>(),
  { startAt: 1 },
);
const answers = defineModel<QuizDraft[]>({ default: () => [] });
const emit = defineEmits<{ submit: []; retry: [] }>();
const answered = computed(
  () =>
    props.questions.filter(
      (_, i) => answers.value[i]?.choice !== undefined || answers.value[i]?.unknown,
    ).length,
);
const correct = computed(() =>
  props.result?.perQuestion
    ? props.result.perQuestion.filter(Boolean).length
    : (props.result?.correct ?? 0),
);
const locked = computed(() => props.disabled || props.busy || !!props.result);
function update(question: number, draft: QuizDraft) {
  const next = [...answers.value];
  next[question] = draft;
  answers.value = next;
}
function pick(question: number, choice?: number) {
  const reasoning = answers.value[question]?.reasoning;
  update(question, choice === undefined ? { unknown: true, reasoning } : { choice, reasoning });
}
function signals(i: number) {
  return props.result?.questionResults?.[i] ?? answers.value[i];
}
function submit() {
  if (!locked.value && answered.value === props.questions.length) emit("submit");
}
const letter = (index: number) => String.fromCharCode(65 + index);
function optionState(question: number, option: number) {
  if (!props.result?.perQuestion)
    return answers.value[question]?.choice === option ? "picked" : "idle";
  const right = props.result.feedback?.[question]?.correctIndex === option;
  if (right || (props.result.perQuestion[question] && answers.value[question]?.choice === option))
    return "correct";
  return answers.value[question]?.choice === option ? "wrong" : "idle";
}
</script>
<template>
  <section v-if="readOnly" class="s-quiz">
    <div v-for="(q, i) in questions" :key="i" class="s-quiz__item s-quiz__question">
      <UiInline :text="q.prompt" />
      <UiCodeBlock v-if="q.code" :language="q.code.language" :code="q.code.source" />
      <ol class="s-quiz__options">
        <li v-for="(option, j) in q.options" :key="j" class="s-cluster">
          <span class="s-quiz__letter" aria-hidden="true">{{ letter(j) }}</span>
          <UiInline :text="option" />
        </li>
      </ol>
    </div>
    <p class="s-quiz__score">{{ readOnlyNote ?? $t("lesson.forkPractice") }}</p>
  </section>
  <form v-else class="s-quiz" :class="{ 'is-judged': result }" @submit.prevent="submit">
    <div v-for="(q, i) in questions" :key="i" class="s-quiz__item">
      <fieldset
        class="s-quiz__question"
        :class="
          result?.perQuestion &&
          (result.perQuestion[i] === null
            ? 'is-unknown'
            : result.perQuestion[i]
              ? 'is-correct'
              : 'is-wrong')
        "
      >
        <legend class="s-quiz__prompt">
          <span class="s-quiz__number">{{ String(startAt + i).padStart(2, "0") }}</span>
          <span class="s-quiz__text"><UiInline :text="q.prompt" /></span>
        </legend>
        <UiCodeBlock v-if="q.code" :language="q.code.language" :code="q.code.source" />
        <div class="s-quiz__options">
          <label
            v-for="(option, j) in q.options"
            :key="j"
            class="s-quiz__option"
            :class="'is-' + optionState(i, j)"
          >
            <input
              type="radio"
              class="s-quiz__input"
              :name="name + '-' + i"
              :value="j"
              :checked="answers[i]?.choice === j"
              :disabled="locked"
              :required="!answers[i]?.unknown"
              @change="pick(i, j)"
            />
            <span class="s-quiz__letter" aria-hidden="true">{{ letter(j) }}</span>
            <span class="s-quiz__option-text"><UiInline :text="option" /></span>
            <span v-if="optionState(i, j) === 'correct'" class="s-quiz__mark"
              ><UiIcon name="check" :size="12" />{{ $t("quiz.right") }}</span
            >
            <span v-else-if="optionState(i, j) === 'wrong'" class="s-quiz__mark"
              ><UiIcon name="x" :size="12" />{{ $t("quiz.yours") }}</span
            >
          </label>
        </div>
        <template v-if="!result">
          <div class="s-quiz__signals">
            <UiButton
              variant="ghost"
              size="sm"
              :icon="answers[i]?.unknown ? 'check' : undefined"
              :aria-pressed="!!answers[i]?.unknown"
              :disabled="locked"
              @click="pick(i)"
              >{{ $t("quiz.unknown") }}</UiButton
            >
            <div
              v-if="answers[i]?.choice !== undefined"
              class="s-quiz__confidence"
              role="group"
              :aria-label="$t('quiz.confidence')"
            >
              <span>{{ $t("quiz.confidence") }}</span>
              <UiButton
                v-for="level in ['sure', 'unsure'] as const"
                :key="level"
                size="sm"
                :aria-pressed="answers[i]?.confidence === level"
                :disabled="locked"
                :icon="answers[i]?.confidence === level ? 'check' : undefined"
                @click="
                  update(i, {
                    ...answers[i],
                    confidence: answers[i]?.confidence === level ? undefined : level,
                  })
                "
                >{{ level === "sure" ? $t("quiz.sure") : $t("quiz.unsure") }}</UiButton
              >
            </div>
          </div>
          <details class="s-quiz__reasoning" :open="!!answers[i]?.reasoning">
            <summary>{{ $t("quiz.addReasoning") }}</summary>
            <UiTextarea
              :model-value="answers[i]?.reasoning"
              :aria-label="$t('quiz.reasoning')"
              :rows="2"
              :maxlength="500"
              :disabled="locked"
              @update:model-value="update(i, { ...answers[i], reasoning: $event })"
            />
          </details>
        </template>
        <div v-if="result?.perQuestion" class="s-quiz__feedback">
          <p class="s-quiz__outcome">
            <UiIcon v-if="result.perQuestion[i] === null" name="info" :size="16" />
            <UiVerdict
              v-else
              :verdict="result.perQuestion[i] ? 'strong' : 'weak'"
              glyph-only
              size="sm"
            />
            {{
              result.perQuestion[i] === null
                ? $t("quiz.unknown")
                : result.perQuestion[i]
                  ? $t("quiz.right")
                  : $t("quiz.wrong")
            }}
            <UiBadge v-if="signals(i)?.confidence">{{
              signals(i)?.confidence === "sure" ? $t("quiz.sure") : $t("quiz.unsure")
            }}</UiBadge>
          </p>
          <p v-if="signals(i)?.reasoning" class="s-quiz__echo">{{ signals(i)?.reasoning }}</p>
          <UiProse
            v-if="result.feedback?.[i]?.explanation"
            :markdown="result.feedback[i]!.explanation!"
            size="sm"
          />
        </div>
      </fieldset>
    </div>
    <footer class="s-quiz__foot">
      <template v-if="result">
        <p class="s-quiz__score" role="status">
          <strong>{{
            $t("quiz.score", {
              correct,
              total: result.perQuestion ? questions.length : result.total,
            })
          }}</strong>
        </p>
        <slot name="result" />
        <UiButton variant="ghost" size="sm" icon="review" @click="$emit('retry')">{{
          $t("quiz.retry")
        }}</UiButton>
      </template>
      <template v-else>
        <UiButton
          type="submit"
          variant="primary"
          :loading="busy"
          :disabled="disabled || answered < questions.length"
        >
          {{ submitLabel ?? $t("quiz.submit") }}
        </UiButton>
        <p class="s-quiz__score" role="status">
          <template v-if="error"><span class="s-quiz__error">{{ error }}</span></template>
          <template v-else>{{
            $t("quiz.answered", { answered, total: questions.length })
          }}</template>
        </p>
      </template>
    </footer>
  </form>
</template>
<style scoped>
.s-quiz {
  display: grid;
  gap: var(--s-6);
  padding: var(--s-5);
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
}
.s-quiz__question {
  display: grid;
  gap: var(--s-3);
  min-width: 0;
}
.s-quiz__item {
  min-width: 0;
}
.s-quiz__item + .s-quiz__item {
  padding-top: var(--s-6);
  border-top: 1px dashed var(--s-line);
}
.s-quiz__prompt {
  display: flex;
  align-items: baseline;
  gap: var(--s-3);
  width: 100%;
  margin-bottom: var(--s-3);
  font: 500 var(--s-text-lg) / 1.45 var(--s-font-read);
}
.s-quiz__number {
  flex: none;
  font: 500 var(--s-text-xs) / 1 var(--s-font-mono);
  font-stretch: 75%;
  color: var(--s-copper);
}
.s-quiz__options {
  display: grid;
  gap: var(--s-2);
}
/* A read-only option keeps its letter beside the text, however long the text is. */
.s-quiz__options > .s-cluster {
  flex-wrap: nowrap;
  align-items: flex-start;
}
.s-quiz__option {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: var(--s-3);
  padding: 0.625rem var(--s-3);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-sm);
  background: var(--s-surface);
  cursor: pointer;
  transition:
    border-color var(--s-dur-1) var(--s-ease),
    background var(--s-dur-1) var(--s-ease);
}
.s-quiz__option:hover {
  border-color: var(--s-ink);
}
.s-quiz__input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: inherit;
}
.s-quiz__option:has(.s-quiz__input:focus-visible) {
  outline: 2px solid var(--s-focus);
  outline-offset: 2px;
}
.s-quiz__letter {
  flex: none;
  display: grid;
  place-items: center;
  width: 1.375rem;
  height: 1.375rem;
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-xs);
  background: var(--s-raised);
  font: 600 var(--s-text-2xs) / 1 var(--s-font-mono);
  font-stretch: 75%;
  color: var(--s-ink-2);
}
.s-quiz__option-text {
  flex: 1;
  min-width: 0;
  line-height: 1.45;
}
.s-quiz__option.is-picked {
  border-color: var(--s-ink);
  background: var(--s-raised);
  box-shadow: inset 0 0 0 1px var(--s-ink);
}
.s-quiz__option.is-picked .s-quiz__letter {
  border-color: var(--s-inverse);
  background: var(--s-inverse);
  color: var(--s-on-inverse);
}
.is-judged .s-quiz__option {
  cursor: default;
}
.is-judged .s-quiz__option:hover {
  border-color: var(--s-line);
}
.is-judged .s-quiz__option.is-idle {
  color: var(--s-ink-3);
}
.s-quiz__option.is-correct,
.is-judged .s-quiz__option.is-correct:hover {
  border-color: var(--s-verdigris);
  background: var(--s-verdigris-soft);
}
.s-quiz__option.is-correct .s-quiz__letter {
  border-color: var(--s-verdigris);
  background: var(--s-verdigris);
  color: var(--s-raised);
}
.s-quiz__option.is-wrong,
.is-judged .s-quiz__option.is-wrong:hover {
  border-color: var(--s-oxide);
  border-style: dashed;
  background: var(--s-oxide-soft);
}
.s-quiz__option.is-wrong .s-quiz__letter {
  border-color: var(--s-oxide);
  color: var(--s-oxide);
}
.s-quiz__option.is-wrong .s-quiz__option-text {
  text-decoration: line-through;
  text-decoration-color: var(--s-oxide);
}
.s-quiz__mark {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding-top: 0.25rem;
  font: 600 var(--s-text-2xs) / 1 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.is-correct > .s-quiz__mark {
  color: var(--s-verdigris);
}
.is-wrong > .s-quiz__mark {
  color: var(--s-oxide);
}
.s-quiz__feedback {
  display: grid;
  gap: var(--s-2);
  padding: var(--s-3) var(--s-4);
  border-left: 2px solid var(--s-line-strong);
}
.s-quiz__outcome {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  font-size: var(--s-text-sm);
  font-weight: 600;
}
.s-quiz__signals,
.s-quiz__confidence {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--s-2);
}
.s-quiz__signals {
  gap: var(--s-3);
}
.s-quiz__confidence,
.s-quiz__reasoning,
.s-quiz__echo {
  font-size: var(--s-text-sm);
  color: var(--s-ink-2);
}
.s-quiz__reasoning summary {
  cursor: pointer;
  padding-block: var(--s-2);
  width: fit-content;
}
.is-unknown .s-quiz__feedback {
  background: var(--s-sunken);
}
.s-quiz__echo {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
@media (pointer: coarse) {
  .s-quiz__signals .s-button,
  .s-quiz__reasoning summary {
    min-height: 44px;
  }
}
.s-quiz__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-3) var(--s-4);
  padding-top: var(--s-4);
  border-top: 1px solid var(--s-line);
}
.s-quiz__score {
  font: 500 var(--s-text-xs) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.04em;
  color: var(--s-ink-3);
}
.s-quiz__score strong {
  font-size: var(--s-text-md);
  color: var(--s-ink);
}
.is-judged .s-quiz__score {
  margin-right: auto;
}
.s-quiz__error {
  color: var(--s-oxide);
}
</style>
