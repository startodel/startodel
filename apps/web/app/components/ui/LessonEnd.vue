<script setup lang="ts">
import type { lessonEndAction } from "../../ui-types/lesson";

const props = defineProps<{
  action: ReturnType<typeof lessonEndAction>;
  unlocked?: string[];
  failed?: boolean;
  marking?: "next" | "review";
}>();
const emit = defineEmits<{ advance: [target: "next" | "review"] }>();
const hintId = useId();
const nav = useTemplateRef("nav");
let retryTarget: "next" | "review" | undefined;

function advance(target: "next" | "review", event: MouseEvent) {
  if (!props.action.marks || props.marking) return;
  retryTarget = event.currentTarget === document.activeElement ? target : undefined;
  emit("advance", target);
}

watch(
  () => props.failed,
  (failed) => {
    if (!failed || !retryTarget || document.activeElement !== document.body) return;
    nav.value?.querySelector<HTMLElement>('button[data-advance="' + retryTarget + '"]')?.focus();
  },
  { flush: "post" },
);
</script>
<template>
  <UiNotice v-if="failed" tone="danger" :title="$t('lesson.readError')" />
  <nav ref="nav" class="lesson-end" :aria-label="$t('topic.lessons')">
    <div class="lesson-end__completion" role="status">
      <p v-if="action.status" class="lesson-end__status">
        <UiIcon name="check" />
        <span>{{ action.status }}</span>
      </p>
      <p v-for="(title, i) in unlocked" :key="i">{{ $t("lesson.unlocked", { title }) }}</p>
    </div>
    <UiButton
      class="lesson-end__next"
      variant="ghost"
      block
      data-advance="next"
      :to="action.marks ? undefined : action.to"
      :loading="marking === 'next'"
      :disabled="!!marking"
      :aria-describedby="action.marks ? hintId : undefined"
      @click="advance('next', $event)"
    >
      <span class="s-eyebrow lesson-end__label">{{ action.label }}</span>
      <span class="lesson-end__title">{{ action.title }}</span>
      <span class="lesson-end__arrow" aria-hidden="true">
        <UiPending v-if="marking === 'next'" />
        <UiIcon v-else name="arrow-right" />
      </span>
    </UiButton>
    <p v-if="action.marks" :id="hintId" class="lesson-end__hint">{{ $t("lesson.markHint") }}</p>
    <div
      v-if="action.review || action.marks || action.to !== action.back"
      class="lesson-end__links"
    >
      <UiButton
        v-if="action.review"
        class="lesson-end__review"
        variant="ghost"
        icon="review"
        data-advance="review"
        :to="action.marks ? undefined : action.review.to"
        :loading="marking === 'review'"
        :disabled="!!marking"
        :aria-describedby="action.marks ? hintId : undefined"
        @click="advance('review', $event)"
      >
        {{ action.review.label }}
      </UiButton>
      <NuxtLinkLocale
        v-if="action.marks || action.to !== action.back"
        class="lesson-end__back"
        :to="action.back"
      >
        <UiIcon name="arrow-left" />
        {{ $t("lesson.toTopic") }}
      </NuxtLinkLocale>
    </div>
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
.lesson-end__next :deep(.s-button__pending) {
  display: none;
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
.lesson-end__next:not(.is-loading):disabled .lesson-end__arrow {
  background: var(--s-well);
  color: var(--s-muted);
}
.lesson-end__hint {
  margin-block-start: var(--s-1);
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
