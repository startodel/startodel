<script setup lang="ts">
import type { lessonEndAction } from "../../ui-types/lesson";
defineProps<{
  action: ReturnType<typeof lessonEndAction>;
  unlocked?: string[];
  failed?: boolean;
  marking?: "next" | "review";
}>();
defineEmits<{ advance: [target: "next" | "review"] }>();
const hintId = useId();
const destinationId = useId();
</script>
<template>
  <UiNotice v-if="failed" tone="danger" :title="$t('lesson.readError')" />
  <nav class="lesson-end" :aria-label="$t('topic.lessons')">
    <div role="status">
      <p v-if="action.status" class="lesson-end__status">
        <UiIcon name="check" />{{ action.status }}
      </p>
      <p v-for="(title, i) in unlocked" :key="i">{{ $t("lesson.unlocked", { title }) }}</p>
    </div>
    <p :id="destinationId">{{ action.description }}</p>
    <div class="s-cluster lesson-end__actions">
      <UiButton
        variant="primary"
        icon-right="arrow-right"
        :to="action.marks ? undefined : action.to"
        :loading="marking === 'next'"
        :disabled="!!marking"
        :aria-describedby="action.marks ? destinationId + ' ' + hintId : destinationId"
        @click="action.marks && $emit('advance', 'next')"
        >{{ $t("lesson.next") }}</UiButton
      >
      <p v-if="action.marks" :id="hintId" class="lesson-end__hint">{{ $t("lesson.markHint") }}</p>
      <UiButton
        v-if="action.review"
        variant="secondary"
        :to="action.marks ? undefined : action.review.to"
        :loading="marking === 'review'"
        :disabled="!!marking"
        :aria-describedby="action.marks ? hintId : undefined"
        @click="action.marks && $emit('advance', 'review')"
        >{{ action.review.label }}</UiButton
      >
      <NuxtLinkLocale class="s-link lesson-end__back" :to="action.back">
        <UiIcon name="arrow-left" />{{ $t("lesson.toTopic") }}
      </NuxtLinkLocale>
    </div>
  </nav>
</template>
<style scoped>
.lesson-end {
  container: lesson-end / inline-size;
  color: var(--s-ink-2);
  font-size: var(--s-text-sm);
  overflow-wrap: anywhere;
}
.lesson-end > p {
  color: var(--s-ink);
  font-size: var(--s-text-md);
  font-weight: 600;
}
.lesson-end__status {
  color: var(--s-verdigris);
}
.lesson-end__status,
.lesson-end__back {
  display: inline-flex;
  align-items: center;
  gap: var(--s-1);
  min-height: var(--s-control-md);
}
.lesson-end__actions :deep(.s-button__text) {
  white-space: normal;
  overflow-wrap: anywhere;
}
.lesson-end__actions {
  margin-top: var(--s-2);
  row-gap: var(--s-2);
}
@container lesson-end (width > 36rem) {
  .lesson-end__hint {
    order: 1;
    flex-basis: 100%;
  }
}
@container lesson-end (max-width: 36rem) {
  .lesson-end__actions {
    flex-direction: column;
    align-items: flex-start;
  }
  .lesson-end__hint {
    margin-block-end: var(--s-2);
  }
}
</style>
