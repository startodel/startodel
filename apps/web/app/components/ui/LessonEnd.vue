<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import { lessonEndAction } from "../../ui-types/lesson";
/**
 * The primary action marks the Lesson read. Completing a Topic reveals the next destination.
 */
const props = defineProps<{
  share?: { url: string; title: string };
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
  <nav class="lesson-end" :class="{ 'lesson-end--share': share }" :aria-label="$t('topic.lessons')">
    <div class="lesson-end__next">
      <UiButton
        v-if="read"
        variant="primary"
        icon-right="arrow-right"
        :to="action.to"
        :title="action.label"
        >{{ action.label ?? $t("lesson.toTopic") }}</UiButton
      >
      <UiButton
        v-else
        variant="primary"
        icon-right="arrow-right"
        :title="action.label"
        :loading="marking && pressed === 'advance'"
        :disabled="marking && pressed !== 'advance'"
        :aria-describedby="hintId"
        @click="press('advance')"
        >{{ action.label ?? $t("lesson.finish") }}</UiButton
      >
      <p v-if="action.hint" :id="hintId" class="s-muted lesson-end__hint">
        {{ $t("lesson.markHint") }}
      </p>
    </div>
    <div class="lesson-end__secondary">
      <UiButton
        v-if="action.back"
        variant="secondary"
        icon="arrow-left"
        :to="previous?.to ?? topicTo"
        :title="previous?.label"
        >{{ previous?.label ?? $t("topic.lessons") }}</UiButton
      >
      <UiBadge v-if="read" tone="verdigris" icon="check" role="status">
        <span>{{ $t("lesson.read") }}</span>
      </UiBadge>
      <UiButton
        v-else
        size="sm"
        icon="check"
        :loading="marking && pressed !== 'advance'"
        :disabled="marking && pressed === 'advance'"
        @click="press('mark')"
        >{{ $t("lesson.mark") }}</UiButton
      >
      <UiShare v-if="share" v-bind="share" size="sm" />
    </div>
  </nav>
</template>
<style scoped>
.lesson-end {
  container: lesson-end / inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr);
  align-items: start;
  gap: var(--s-3) var(--s-4);
}
.lesson-end--share {
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
}
.lesson-end__next {
  grid-area: 1 / 2;
  display: grid;
  justify-items: end;
  gap: var(--s-1);
  text-align: center;
}
.lesson-end__secondary {
  grid-area: 1 / 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-2);
}
.lesson-end :deep(.s-button__text) {
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.35;
}
.lesson-end__hint {
  margin: 0;
  font-size: var(--s-text-sm);
}
@container lesson-end (max-width: 36rem) {
  .lesson-end__next,
  .lesson-end__secondary {
    grid-area: auto / 1 / auto / -1;
  }
  .lesson-end__next {
    justify-items: stretch;
  }
}
</style>
