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
    /** Keep the just-checked feedback in place of the compact review note. */
    freshFeedback?: boolean;
  }>(),
  { startAt: 1 },
);
const answers = defineModel<QuizDraft[]>({ default: () => [] });
const emit = defineEmits<{ submit: [response: QuizResponse]; retry: [] }>();
const feedbackRegions = useTemplateRef("feedbackRegions");
const slots = useSlots();
const interactiveFeedback = computed(() => !!slots.continue || props.freshFeedback);
function focusFeedback() {
  // The learner may have moved to another control while a check or score was pending.
  if (document.activeElement !== document.body) return;
  const region = feedbackRegions.value?.[0];
  region?.focus({ preventScroll: props.freshFeedback });
  if (props.freshFeedback) region?.scrollIntoView({ block: "start" });
}
onMounted(() => {
  if (props.freshFeedback) focusFeedback();
});
watch(
  () => props.result,
  (result) => {
    if (result?.perQuestion && slots.continue) focusFeedback();
  },
  { flush: "post" },
);
function answerDescription(i: number) {
  const feedback = props.result?.feedback?.[i];
  return (
    [
      feedback?.optionFeedback && props.name + "-option-feedback-" + i,
      feedback?.explanation && props.name + "-explanation-" + i,
    ]
      .filter(Boolean)
      .join(" ") || undefined
  );
}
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
      <UiInline class="s-quiz__prompt" :lang="q.promptLang ?? q.lang" :text="q.prompt" />
      <UiCodeViewer v-if="q.code" :language="q.code.language" :code="q.code.source" />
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
        <UiCodeViewer v-if="q.code" :language="q.code.language" :code="q.code.source" />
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
              :aria-describedby="option.picked ? answerDescription(i) : undefined"
              :disabled="locked"
              required
              @keydown.enter.prevent="
                update(i, option.choice === null ? { unknown: true } : { choice: option.choice })
              "
              @change="
                update(i, option.choice === null ? { unknown: true } : { choice: option.choice })
              "
            />
            <span class="s-quiz__letter" aria-hidden="true">
              <UiIcon v-if="option.state === 'picked'" name="check" :size="14" />
              <template v-else>{{ letter(j) }}</template>
            </span>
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
        <slot
          v-if="$slots['review-note'] && !freshFeedback"
          name="review-note"
          :explanation-id="name + '-explanation-' + i"
        />
        <div
          v-else-if="result?.perQuestion"
          ref="feedbackRegions"
          :tabindex="interactiveFeedback ? -1 : undefined"
          :role="interactiveFeedback ? 'region' : undefined"
          :aria-describedby="interactiveFeedback ? answerDescription(i) : undefined"
          :aria-labelledby="interactiveFeedback ? name + '-outcome-' + i : undefined"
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
  border-radius: var(--s-radius-md);
  background: var(--s-raised);
}
.s-quiz--embedded {
  padding: 0;
  background: transparent;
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
  font: 500 var(--s-text-lg) / 1.45 var(--s-font-read);
}
legend.s-quiz__prompt {
  display: flex;
  align-items: baseline;
  gap: var(--s-3);
  width: 100%;
  margin-bottom: var(--s-3);
}
.s-quiz__number {
  flex: none;
  font: 500 var(--s-text-xs) / 1 var(--s-font-mono);
  color: var(--s-stone);
}
.s-quiz__option-feedback {
  display: block;
  margin-top: var(--s-2);
  color: var(--s-muted);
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
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-sm);
  background: var(--s-raised);
  cursor: pointer;
  transition:
    border-color var(--s-dur-1) var(--s-ease),
    background var(--s-dur-1) var(--s-ease);
}
.s-quiz__option.is-idle:hover:has(:enabled) {
  border-color: var(--s-ink);
}
.s-quiz__option:has(:disabled) {
  cursor: default;
}
.s-quiz__input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: inherit;
}
.s-quiz__option:has(.s-quiz__input:focus-visible) {
  outline: 2px solid var(--s-stone);
  outline-offset: 3px;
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
  font: 600 var(--s-text-xs) / 1 var(--s-font-mono);
  color: var(--s-muted);
}
.s-quiz__option-body {
  flex: 1;
  min-width: 0;
  line-height: 1.45;
}
.s-quiz__option:is(.is-picked, .is-unknown) {
  --_state: var(--s-stone);
  background: var(--s-selected);
}
.s-quiz__option.is-correct {
  --_state: var(--s-sage);
  background: var(--s-success);
}
.s-quiz__option.is-wrong {
  --_state: var(--s-oxide);
  background: var(--s-error);
  border-style: dashed;
}
.s-quiz__option:not(.is-idle) {
  border-color: var(--_state);
}
.s-quiz__option:not(.is-idle) .s-quiz__letter {
  background: transparent;
  border-color: var(--_state);
  color: var(--_state);
}
.s-quiz__option:has(> input:checked) .s-quiz__letter {
  box-shadow: inset 0 0 0 1px currentColor;
  font-weight: 700;
}
.s-quiz__option.is-idle:has(:disabled) {
  color: var(--s-muted);
}
.s-quiz__option.is-wrong .s-quiz__option-text {
  text-decoration: line-through;
  text-decoration-color: currentColor;
}
.s-quiz__mark {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding-top: 0.25rem;
  font: 600 var(--s-text-xs) / 1 var(--s-font-mono);
}
.s-quiz__option .s-quiz__mark {
  color: var(--_state);
}
.s-quiz__feedback {
  display: grid;
  gap: var(--s-2);
  padding: var(--s-3) var(--s-4);
  border-left: 2px solid var(--s-line-strong);
}
/* Keep the outcome above even a long explanation, clear of the sticky Lesson navigation. */
.s-quiz--embedded .s-quiz__feedback {
  scroll-margin-block-start: var(--s-block-offset, var(--s-20));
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
  background: var(--s-well);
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
  letter-spacing: 0.04em;
  color: var(--s-muted);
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
