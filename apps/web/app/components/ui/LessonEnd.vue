<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import { lessonEndAction } from "../../ui-types/lesson";
/**
 * The primary action marks the Lesson read. Completing a Topic reveals the next destination.
 */
const props = defineProps<{
  read?: boolean;
  /** Marking the Lesson read failed. */
  failed?: boolean;
  marking?: boolean;
  /** The Lesson before this one. Without it the link goes back to the Topic. */
  previous?: { label: string; to: LinkTarget };
  next?: { label: string; to: LinkTarget };
  completion?: { unlocked: string[]; next: { label: string; to: LinkTarget } };
  topicTo: LinkTarget;
}>();
const emit = defineEmits<{ mark: []; advance: [to: LinkTarget] }>();
const action = computed(() =>
  lessonEndAction({ ...props, next: props.completion?.next ?? props.next }),
);
// Which button started the current request, so only that one shows it is pending.
const hintId = useId();
const pressed = ref<"mark" | "advance">();
watch(
  () => props.marking,
  (busy) => busy || (pressed.value = undefined),
);
function press(button: "mark" | "advance") {
  pressed.value = button;
  if (button === "mark") emit("mark");
  else emit("advance", action.value.to);
}
</script>
<template>
  <UiNotice v-if="failed" tone="danger" :title="$t('lesson.readError')" />
  <UiNotice v-if="completion" tone="success" :title="$t('lesson.topicComplete')">
    <p v-for="(title, i) in completion.unlocked" :key="i">{{ $t("lesson.unlocked", { title }) }}</p>
  </UiNotice>
  <nav class="lesson-end" :aria-label="$t('topic.lessons')">
    <UiButton v-if="action.back" variant="ghost" icon="arrow-left" :to="previous?.to ?? topicTo">{{
      previous?.label ?? $t("topic.lessons")
    }}</UiButton>
    <div class="lesson-end__actions">
      <UiBadge v-if="read" tone="verdigris" icon="check" role="status" class="lesson-end__read">
        <span>{{ $t("lesson.read") }}</span>
      </UiBadge>
      <UiButton
        v-else
        icon="check"
        :loading="marking && pressed !== 'advance'"
        :disabled="marking && pressed === 'advance'"
        @click="press('mark')"
        >{{ $t("lesson.mark") }}</UiButton
      >
      <div class="lesson-end__next">
        <UiButton v-if="read" variant="primary" icon-right="arrow-right" :to="action.to">{{
          action.label ?? (read ? $t("lesson.toTopic") : $t("lesson.finish"))
        }}</UiButton>
        <UiButton
          v-else
          variant="primary"
          icon-right="arrow-right"
          :loading="marking && pressed === 'advance'"
          :disabled="marking && pressed !== 'advance'"
          :aria-describedby="hintId"
          @click="press('advance')"
          >{{ action.label ?? (read ? $t("lesson.toTopic") : $t("lesson.finish")) }}</UiButton
        >
        <p v-if="action.hint" :id="hintId" class="s-muted lesson-end__hint">
          {{ $t("lesson.markHint") }}
        </p>
      </div>
    </div>
  </nav>
</template>
<style scoped>
.lesson-end {
  container: lesson-end / inline-size;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--s-3) var(--s-4);
}
.lesson-end__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: flex-end;
  gap: var(--s-3);
  margin-inline-start: auto;
}
.lesson-end__read {
  align-self: center;
}
.lesson-end__next {
  display: grid;
  justify-items: end;
  gap: var(--s-1);
  min-width: 0;
}
.lesson-end__hint {
  margin: 0;
  font-size: var(--s-text-sm);
}
/* On a phone the main button comes first and spans the width, the quiet one sits under it. */
@container lesson-end (max-width: 36rem) {
  .lesson-end__actions {
    flex-direction: column-reverse;
    align-items: stretch;
    width: 100%;
  }
  .lesson-end__next {
    justify-items: stretch;
    text-align: center;
  }
  .lesson-end__read {
    align-self: center;
  }
}
</style>
