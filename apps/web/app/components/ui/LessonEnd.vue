<script setup lang="ts">
import type { lessonEndAction } from "../../ui-types/lesson";

const props = defineProps<{
  action: ReturnType<typeof lessonEndAction>;
  failed?: "save" | "verify" | boolean;
  marking?: boolean;
}>();
const emit = defineEmits<{ advance: [target: "next"] }>();
const hintId = useId();
const nav = useTemplateRef("nav");
const completion = useTemplateRef("completion");
let retryFocused = false;

function mark(event: MouseEvent) {
  if (!props.action.marks || props.marking) return;
  retryFocused = event.currentTarget === document.activeElement;
  emit("advance", "next");
}
function focusContinuation() {
  const target = nav.value?.querySelector<HTMLElement>(".lesson-end__next") ?? completion.value;
  target?.focus({ preventScroll: true });
}
defineExpose({ focusContinuation });

watch(
  () => props.action.marks,
  (marks) => {
    if (!marks && retryFocused && document.activeElement === document.body) focusContinuation();
  },
  { flush: "post" },
);
watch(
  () => props.failed,
  (failed) => {
    if (failed && retryFocused && document.activeElement === document.body)
      nav.value?.querySelector<HTMLElement>("[data-mark-read]")?.focus({ preventScroll: true });
  },
  { flush: "post" },
);
</script>
<template>
  <nav ref="nav" class="lesson-end" :aria-label="$t('topic.lessons')">
    <template v-if="action.marks">
      <p :id="hintId" class="lesson-end__hint">{{ $t("lesson.markHint") }}</p>
      <div class="lesson-end__actions">
        <UiButton
          class="lesson-end__mark"
          data-mark-read
          variant="primary"
          icon="check"
          :aria-describedby="hintId"
          :loading="marking"
          :disabled="marking"
          @click="mark"
        >
          {{ failed === "verify" ? $t("lesson.verifyRead") : $t("lesson.markRead") }}
        </UiButton>
        <slot name="feedback" />
      </div>
      <UiNotice
        v-if="failed"
        class="lesson-end__error"
        tone="danger"
        :title="failed === 'verify' ? $t('lesson.verifyReadError') : $t('lesson.readError')"
      />
    </template>
    <template v-else>
      <div ref="completion" class="lesson-end__completion" role="status" tabindex="-1">
        <p v-if="action.status" class="lesson-end__status">
          <UiIcon name="check" />
          <span>{{ action.status }}</span>
        </p>
      </div>
      <UiButton class="lesson-end__next" variant="ghost" block :to="action.to">
        <span class="s-eyebrow lesson-end__label">{{ action.label }}</span>
        <span class="lesson-end__title">{{ action.title }}</span>
        <span class="lesson-end__arrow" aria-hidden="true">
          <UiIcon name="arrow-right" />
        </span>
      </UiButton>
      <div v-if="action.review || action.to !== action.back" class="lesson-end__links">
        <UiButton
          v-if="action.review?.to"
          class="lesson-end__review"
          variant="ghost"
          icon="review"
          :to="action.review.to"
        >
          {{ action.review.label }}
        </UiButton>
        <NuxtLinkLocale v-if="action.to !== action.back" class="lesson-end__back" :to="action.back">
          <UiIcon name="arrow-left" />
          {{ $t("lesson.toTopic") }}
        </NuxtLinkLocale>
      </div>
      <div v-if="$slots.feedback" class="lesson-end__feedback"><slot name="feedback" /></div>
    </template>
  </nav>
</template>
<style scoped>
.lesson-end {
  container: lesson-end / inline-size;
  border-block-start: 1px solid var(--s-line);
  padding-block-start: var(--s-4);
  color: var(--s-muted);
  font-size: var(--s-text-sm);
  overflow-wrap: anywhere;
}
.lesson-end__completion:not(:empty) {
  margin-block-end: var(--s-3);
}
.lesson-end__status {
  display: flex;
  align-items: baseline;
  gap: var(--s-2);
  margin: 0;
  color: var(--s-sage);
  font: 400 var(--s-text-xs) / 1.4 var(--s-font-mono);
}
.lesson-end__status :deep(.s-icon) {
  align-self: center;
}
.lesson-end :deep(.s-button.lesson-end__next) {
  position: relative;
  justify-content: flex-start;
  min-height: max(2.75rem, var(--s-control-sm));
  padding: var(--s-1) var(--s-16) var(--s-1) 0;
  border: 0;
  border-radius: var(--s-radius-xs);
  background: transparent;
  text-align: start;
}
.lesson-end__next :deep(.s-button__text) {
  text-wrap: initial;
}
.lesson-end__label,
.lesson-end__title {
  display: block;
}
.lesson-end__label {
  margin-block-end: var(--s-1);
}
.lesson-end__title {
  max-width: 35ch;
  color: var(--s-ink);
  font: 540 clamp(var(--s-text-xl), 3.2cqi, 1.6875rem) / 1.31 var(--s-font-read);
  letter-spacing: -0.03em;
  text-wrap: pretty;
}
.lesson-end__next:hover:not(:disabled) .lesson-end__title {
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 0.16em;
}
.lesson-end__arrow {
  position: absolute;
  inset-inline-end: var(--s-1);
  inset-block-start: 50%;
  display: grid;
  place-items: center;
  inline-size: 2.75rem;
  block-size: 2.75rem;
  border-radius: var(--s-radius-pill);
  background: var(--s-copper);
  color: var(--s-on-copper);
  transform: translateY(-50%);
}
.lesson-end__arrow :deep(.s-icon) {
  inline-size: 1.3125rem;
  block-size: 1.3125rem;
}
.lesson-end__next:hover:not(:disabled) .lesson-end__arrow {
  background: var(--s-copper-hover);
}
.lesson-end__hint {
  margin: 0 0 var(--s-3);
  font-size: 0.875rem;
}
.lesson-end__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-start;
  gap: var(--s-1) var(--s-5);
}
.lesson-end__actions :deep(.s-comments-trigger),
.lesson-end__actions :deep(.s-button.lesson-end__mark) {
  min-height: 2.875rem;
}
.lesson-end__actions :deep(.s-comments-trigger),
.lesson-end__feedback :deep(.s-comments-trigger) {
  font-size: 0.875rem;
}
.lesson-end__feedback,
.lesson-end__error {
  margin-block-start: var(--s-2);
}
@container lesson-end (max-width: 24rem) {
  .lesson-end__actions {
    flex-direction: column;
    align-items: flex-start;
  }
}
.lesson-end__links {
  display: flex;
  align-items: center;
  gap: var(--s-6);
  margin-block-start: var(--s-3);
  border-block-start: 1px solid var(--s-line);
}
.lesson-end :deep(.s-button.lesson-end__review),
.lesson-end__back {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  min-height: max(2.75rem, var(--s-control-sm));
  gap: var(--s-2);
  padding: var(--s-1) 0;
  border: 0;
  border-radius: var(--s-radius-xs);
  background: transparent;
  color: var(--s-muted);
  font: 400 0.875rem / 1.4 var(--s-font-read);
  text-align: start;
  text-decoration: none;
}
.lesson-end__review :deep(.s-button__text) {
  text-wrap: initial;
}
.lesson-end__back {
  margin-inline-start: auto;
  flex: none;
}
.lesson-end :deep(.s-button.lesson-end__review:hover:not(:disabled)),
.lesson-end__back:hover {
  color: var(--s-ink);
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
@container lesson-end (max-width: 34rem) {
  .lesson-end__links {
    flex-direction: column;
    align-items: flex-start;
    gap: 0;
  }
  .lesson-end__back {
    margin-inline-start: 0;
  }
}
</style>
