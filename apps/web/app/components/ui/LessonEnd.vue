<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
/** The end of the Owner's Lesson: mark it read, then go to the Lesson before or after it. */
defineProps<{
  read?: boolean;
  /** Marking the Lesson read failed. */
  failed?: boolean;
  marking?: boolean;
  /** The Lesson before this one. Without it the link goes back to the Topic. */
  previous?: { label: string; to: LinkTarget };
  next?: { label: string; to: LinkTarget };
  topicTo: LinkTarget;
}>();
defineEmits<{ mark: [] }>();
</script>
<template>
  <UiNotice v-if="failed" tone="danger" :title="$t('lesson.readError')" />
  <UiNotice v-if="read" tone="success" :title="$t('lesson.read')">{{
    $t("lesson.readHint")
  }}</UiNotice>
  <div v-else>
    <UiButton
      icon="check"
      :variant="next ? 'secondary' : 'primary'"
      :loading="marking"
      @click="$emit('mark')"
      >{{ $t("lesson.mark") }}</UiButton
    >
  </div>
  <nav class="s-cluster lesson__nav" :aria-label="$t('topic.lessons')">
    <UiButton icon="arrow-left" :to="previous?.to ?? topicTo">{{
      previous?.label ?? $t("topic.lessons")
    }}</UiButton>
    <UiButton v-if="next" variant="primary" icon-right="arrow-right" :to="next.to">{{
      next.label
    }}</UiButton>
  </nav>
</template>
