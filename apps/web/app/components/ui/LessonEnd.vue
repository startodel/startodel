<script setup lang="ts">
import type { lessonEndAction } from "../../ui-types/lesson";
defineProps<{
  action: ReturnType<typeof lessonEndAction>;
  unlocked?: string[];
  failed?: boolean;
  marking?: boolean;
}>();
defineEmits<{ advance: [] }>();
const hintId = useId();
</script>
<template>
  <UiNotice v-if="failed" tone="danger" :title="$t('lesson.readError')" />
  <nav class="lesson-end" :aria-label="$t('topic.lessons')">
    <div class="lesson-end__row">
      <div role="status">
        <p v-if="action.status" class="lesson-end__status">
          <UiIcon name="check" />{{ action.status }}
        </p>
        <p v-for="(title, i) in unlocked" :key="i">{{ $t("lesson.unlocked", { title }) }}</p>
      </div>
      <NuxtLinkLocale class="s-link lesson-end__back" :to="action.back">
        <UiIcon name="arrow-left" />{{ $t("lesson.toTopic") }}
      </NuxtLinkLocale>
      <div class="lesson-end__next">
        <UiButton
          variant="primary"
          icon-right="arrow-right"
          :to="action.marks ? undefined : action.to"
          :loading="marking"
          :disabled="marking"
          :aria-describedby="action.hint ? hintId : undefined"
          @click="action.marks && $emit('advance')"
          >{{ action.label }}</UiButton
        >
        <p v-if="action.hint" :id="hintId">{{ $t("lesson.markHint") }}</p>
      </div>
    </div>
  </nav>
</template>
<style scoped>
.lesson-end {
  container: lesson-end / inline-size;
}
.lesson-end__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto fit-content(65%);
  align-items: start;
  gap: var(--s-3) var(--s-5);
  color: var(--s-ink-2);
  font-size: var(--s-text-sm);
  overflow-wrap: anywhere;
}
.lesson-end__status,
.lesson-end__back {
  display: inline-flex;
  align-items: center;
  gap: var(--s-1);
  min-height: var(--s-control-md);
}
.lesson-end__next {
  display: grid;
  min-width: 0;
  gap: var(--s-2);
  text-align: center;
}
.lesson-end__next :deep(.s-button__text) {
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.35;
}
@container lesson-end (max-width: 36rem) {
  .lesson-end__row {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
  .lesson-end__row [role="status"] > :last-child {
    margin-bottom: var(--s-3);
  }
  .lesson-end__back {
    order: 1;
    justify-self: center;
    margin-top: var(--s-2);
  }
}
</style>
