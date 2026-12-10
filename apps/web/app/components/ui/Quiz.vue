<script setup lang="ts">
import type { PublicQuizQuestion, QuizConfidence, QuizResponse } from "@startodel/core";
import { quizScore, type QuizDraft, type QuizResult } from "../../ui-types/quiz";
const props = withDefaults(
  defineProps<{
    questions: (PublicQuizQuestion & { promptLang?: string })[];
    /** Set after submission. While it is set the options are locked. */
    result?: QuizResult;
    readOnly?: boolean;
    readOnlyNote?: string;
    disabled?: boolean;
    busy?: boolean;
    /** Shown when the answers could not be recorded. */
    error?: string;
    /** A unique prefix for input names when several quizzes share a page. */
    name: string;
    /** Number questions from this value. A Practice Quiz spans several Lessons. */
    startAt?: number;
    /** A disclosure outside the card supplies the visible prompt in a Lesson Quiz result. */
    promptId?: string;
  }>(),
  { startAt: 1 },
);
const answers = defineModel<QuizDraft[]>({ default: () => [] });
const emit = defineEmits<{ submit: [response: QuizResponse]; retry: [] }>();
const feedbackRegions = useTemplateRef("feedbackRegions");
watch(
  () => props.result,
  (result) => {
    if (result?.perQuestion) feedbackRegions.value?.[0]?.focus();
  },
  { flush: "post" },
);
const locked = computed(() => props.disabled || props.busy || !!props.result);
function update(question: number, draft: QuizDraft) {
  const next = [...answers.value];
  next[question] = draft;
  answers.value = next;
}
function signals(i: number) {
  return props.result?.questionResults?.[i] ?? answers.value[i];
}
function submit(confidence?: QuizConfidence) {
  const draft = answers.value[0];
  if (locked.value || !draft) return;
  if (draft.unknown) emit("submit", { unknown: true });
  else if (draft.choice !== undefined && confidence) {
    const response = { choice: draft.choice, confidence };
    update(0, response);
    emit("submit", response);
  }
}
const letter = (index: number) => String.fromCharCode(65 + index);
function optionState(question: number, choice: number | null, picked: boolean) {
  if (!props.result?.perQuestion) return picked ? "picked" : "idle";
  if (choice === null) return picked ? "unknown" : "idle";
  if (
    props.result.feedback?.[question]?.correctIndex === choice ||
    (picked && props.result.perQuestion[question])
  )
    return "correct";
  return picked ? "wrong" : "idle";
}
const options = computed(() =>
  props.questions.map((q, i) =>
    [...q.options, null].map((text, j) => {
      const choice = text === null ? null : j;
      const picked =
        choice === null ? answers.value[i]?.unknown === true : answers.value[i]?.choice === choice;
      return { text, choice, picked, state: optionState(i, choice, picked) };
    }),
  ),
);
</script>
<template>
  <section v-if="readOnly" class="s-quiz">
    <div v-for="(q, i) in questions" :key="i" class="s-quiz__item s-quiz__question">
      <UiInline :lang="q.promptLang ?? q.lang" :text="q.prompt" />
      <UiCodeBlock v-if="q.code" :language="q.code.language" :code="q.code.source" />
      <ol class="s-quiz__options">
        <li v-for="(option, j) in q.options" :key="j" class="s-cluster">
          <span class="s-quiz__letter" aria-hidden="true">{{ letter(j) }}</span>
          <UiInline :lang="q.lang" :text="option" />
        </li>
      </ol>
    </div>
    <p class="s-quiz__score">{{ readOnlyNote ?? $t("lesson.startPractice") }}</p>
  </section>
  <form
    v-else
    class="s-quiz"
    :class="{
      'is-judged': result,
      's-quiz--embedded': $slots['review-note'],
      's-quiz--named': promptId,
    }"
    @submit.prevent
  >
    <div v-for="(q, i) in questions" :key="i" class="s-quiz__item">
      <fieldset
        class="s-quiz__question"
        :aria-labelledby="promptId"
        :class="
          result?.perQuestion &&
          (result.perQuestion[i] === null
            ? 'is-unknown'
            : result.perQuestion[i]
              ? 'is-correct'
              : 'is-wrong')
        "
      >
        <legend v-if="!promptId" class="s-quiz__prompt">
          <span class="s-quiz__number">{{ String(startAt + i).padStart(2, "0") }}</span>
          <span class="s-quiz__text"
            ><UiInline :lang="q.promptLang ?? q.lang" :text="q.prompt"
          /></span>
        </legend>
        <UiCodeBlock v-if="q.code" :language="q.code.language" :code="q.code.source" />
        <div class="s-quiz__options">
          <label
            v-for="(option, j) in options[i]"
            :key="j"
            class="s-quiz__option"
            :class="'is-' + option.state"
          >
            <input
              type="radio"
              class="s-quiz__input"
              :name="name + '-' + i"
              :value="option.choice ?? 'unknown'"
              :checked="option.picked"
              :disabled="locked"
              required
              @keydown.enter.prevent="
                update(i, option.choice === null ? { unknown: true } : { choice: option.choice })
              "
              @change="
                update(i, option.choice === null ? { unknown: true } : { choice: option.choice })
              "
            />
            <span class="s-quiz__letter" aria-hidden="true">{{ letter(j) }}</span>
            <span class="s-quiz__option-body">
              <UiInline
                class="s-quiz__option-text"
                :lang="option.text === null ? undefined : q.lang"
                :text="option.text ?? $t('quiz.unknown')"
              />
              <UiInline
                v-if="option.picked && result?.feedback?.[i]?.optionFeedback"
                :id="name + '-option-feedback-' + i"
                class="s-quiz__option-feedback"
                :lang="q.lang"
                :text="result.feedback[i]!.optionFeedback!"
              />
            </span>
            <span v-if="option.state === 'correct'" class="s-quiz__mark"
              ><UiIcon name="check" :size="12" />{{ $t("quiz.right") }}</span
            >
            <span v-else-if="option.state === 'wrong'" class="s-quiz__mark"
              ><UiIcon name="x" :size="12" />{{ $t("quiz.yours") }}</span
            >
            <span v-else-if="option.state === 'unknown'" class="s-quiz__mark" aria-hidden="true"
              ><UiIcon name="info" :size="12" />{{ $t("quiz.yours") }}</span
            >
          </label>
        </div>
        <slot v-if="$slots['review-note']" name="review-note" />
        <div
          v-else-if="result?.perQuestion"
          ref="feedbackRegions"
          :tabindex="$slots.continue ? -1 : undefined"
          :role="$slots.continue ? 'region' : undefined"
          :aria-describedby="
            $slots.continue
              ? [
                  result.feedback?.[i]?.optionFeedback && name + '-option-feedback-' + i,
                  result.feedback?.[i]?.explanation && name + '-explanation-' + i,
                ]
                  .filter(Boolean)
                  .join(' ') || undefined
              : undefined
          "
          :aria-labelledby="$slots.continue ? name + '-outcome-' + i : undefined"
          class="s-quiz__feedback"
        >
          <p :id="name + '-outcome-' + i" class="s-quiz__outcome">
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
          <UiProse
            v-if="result.feedback?.[i]?.explanation"
            :id="name + '-explanation-' + i"
            :lang="q.explanationLang ?? q.lang"
            :markdown="result.feedback[i]!.explanation!"
            size="sm"
          />
        </div>
      </fieldset>
      <slot name="after-question" :index="i" />
    </div>
    <footer v-if="!$slots['review-note']" class="s-quiz__foot">
      <slot v-if="result && $slots.continue" name="continue" />
      <template v-else-if="result">
        <p class="s-quiz__score" role="status">
          <strong>{{ $t("quiz.score", quizScore(result)) }}</strong>
        </p>
        <slot name="result" />
        <UiButton variant="ghost" size="sm" icon="review" @click="$emit('retry')">{{
          $t("quiz.retry")
        }}</UiButton>
      </template>
      <div v-else class="s-quiz__actions">
        <UiButton
          v-if="answers[0]?.unknown"
          variant="primary"
          :disabled="locked"
          @click="submit()"
          >{{ $t("quiz.answer") }}</UiButton
        >
        <template v-else>
          <UiButton
            variant="secondary"
            :disabled="locked || answers[0]?.choice === undefined"
            @click="submit('sure')"
            >{{ $t("quiz.submitSure") }}</UiButton
          >
          <UiButton
            variant="secondary"
            :disabled="locked || answers[0]?.choice === undefined"
            @click="submit('unsure')"
            >{{ $t("quiz.submitUnsure") }}</UiButton
          >
        </template>
      </div>
      <p v-if="error" class="s-quiz__error" role="alert">{{ error }}</p>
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
.s-quiz--embedded {
  border: 0;
  background: transparent;
}
.s-quiz--named {
  padding-top: 0;
}
.s-quiz--embedded .is-wrong:has(> input:checked) {
  border-width: 2px;
  padding: calc(0.625rem - 1px) calc(var(--s-3) - 1px);
}
.s-quiz--embedded .is-correct:has(> input:checked) {
  box-shadow: inset 0 0 0 1px var(--s-verdigris);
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
.s-quiz__option-feedback {
  display: block;
  margin-top: var(--s-2);
  color: var(--s-ink-2);
  font-size: var(--s-text-sm);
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
.s-quiz__option-body {
  flex: 1;
  min-width: 0;
  line-height: 1.45;
}
.s-quiz__option.is-picked,
.is-judged .s-quiz__option.is-unknown {
  border-color: var(--s-ink);
  background: var(--s-raised);
  box-shadow: inset 0 0 0 1px var(--s-ink);
}
.s-quiz__option.is-picked .s-quiz__letter,
.s-quiz__option.is-unknown .s-quiz__letter {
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
.s-quiz__actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--s-2);
  width: min(100%, calc(10rem * 2 + var(--s-2)));
}
.s-quiz__actions:has(> :only-child) {
  grid-template-columns: 1fr;
}
.is-unknown .s-quiz__feedback {
  background: var(--s-sunken);
}
@media (pointer: coarse) {
  .s-quiz__option {
    min-height: 44px;
  }
}
.s-quiz__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-3) var(--s-4);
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
