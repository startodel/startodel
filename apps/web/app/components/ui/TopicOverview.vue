<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import type { TopicDetails } from "../../ui-types/topic";
/** A Topic on its own page, outside a Track board. */
defineProps<{
  /** The Topic. Absent while it loads. */
  details?: TopicDetails | null;
  loadFailed?: boolean;
  lessonTo?: (lessonId: string) => LinkTarget;
  topicTo?: (topicId: string) => LinkTarget;
}>();
defineEmits<{ retry: [] }>();
</script>
<template>
  <div class="s-stack">
    <UiPageHeader
      :kicker="$t('progress.topic')"
      :title="details?.topic.title ?? $t('topic.lessons')"
    />
    <UiNotice v-if="loadFailed" tone="danger" :title="$t('topic.load')">
      <template #actions
        ><UiButton @click="$emit('retry')">{{ $t("common.retry") }}</UiButton></template
      >
    </UiNotice>
    <UiTopicDetails
      v-else-if="details"
      :details="details"
      :lesson-to="lessonTo"
      :topic-to="topicTo"
    />
    <UiSkeletonList v-else />
  </div>
</template>
