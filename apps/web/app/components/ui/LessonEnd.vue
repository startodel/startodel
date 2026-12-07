<script setup lang="ts">
import type { lessonEndAction } from "../../ui-types/lesson";
const props = defineProps<{
  action: ReturnType<typeof lessonEndAction>;
  unlocked?: string[];
  failed?: boolean;
  marking?: boolean;
}>();
const emit = defineEmits<{ mark: []; advance: [] }>();
const hintId = useId();
const pressed = ref<"mark" | "advance">();
watch(
  () => props.marking,
  (busy) => busy || (pressed.value = undefined),
);
function press(button: "mark" | "advance") {
  if (props.marking) return;
  pressed.value = button;
  if (button === "mark") emit("mark");
  else emit("advance");
}
</script>
<template>
  <UiNotice v-if="failed" tone="danger" :title="$t('lesson.readError')" />
  <nav class="lesson-end" :aria-label="$t('topic.lessons')">
    <div class="lesson-end__row">
      <div class="lesson-end__progress">
        <div role="status">
          <p v-if="action.status" class="lesson-end__status">
            <UiIcon name="check" />{{ action.status }}
          </p>
          <p v-for="(title, i) in unlocked" :key="i">{{ $t("lesson.unlocked", { title }) }}</p>
        </div>
        <template v-if="action.hint">
          <p :id="hintId">{{ $t("lesson.markHint") }}</p>
          <UiButton
            variant="ghost"
            size="sm"
            :loading="marking && pressed === 'mark'"
            :disabled="marking && pressed !== 'mark'"
            @click="press('mark')"
            >{{ $t("lesson.mark") }}</UiButton
          >
        </template>
      </div>
      <NuxtLinkLocale class="s-link lesson-end__back" :to="action.back">
        <UiIcon name="arrow-left" />{{ $t("lesson.toTopic") }}
      </NuxtLinkLocale>
      <UiButton
        variant="primary"
        icon-right="arrow-right"
        :to="action.marks ? undefined : action.to"
        :loading="marking && pressed === 'advance'"
        :disabled="marking && pressed !== 'advance'"
        :aria-describedby="action.hint ? hintId : undefined"
        @click="action.marks && press('advance')"
        >{{ action.label }}</UiButton
      >
    </div>
  </nav>
</template>
<style scoped>
.lesson-end {
  container: lesson-end / inline-size;
}
.lesson-end__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--s-3) var(--s-4);
}
.lesson-end__progress {
  margin-inline-end: auto;
  color: var(--s-ink-2);
  font-size: var(--s-text-sm);
  overflow-wrap: anywhere;
}
.lesson-end__progress p {
  margin: 0;
}
.lesson-end__status,
.lesson-end__back {
  display: inline-flex;
  align-items: center;
  gap: var(--s-1);
}
.lesson-end__back {
  padding-block: var(--s-2);
  font-size: var(--s-text-sm);
}
.lesson-end :deep(.s-button__text) {
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.35;
}
@container lesson-end (max-width: 36rem) {
  .lesson-end__row {
    flex-direction: column;
    align-items: stretch;
  }
  .lesson-end__back {
    order: 1;
    align-self: center;
  }
}
</style>
