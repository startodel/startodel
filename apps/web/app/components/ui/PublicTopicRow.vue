<script setup lang="ts">
import type { PublicTrackTopic, TopicProgress } from "../../ui-types/track";
defineProps<{
  topic: PublicTrackTopic;
  initiallyOpen: boolean;
  progress?: TopicProgress;
}>();
const details = useTemplateRef("details");
// Native disclosure supplies the accessible state until hydration, including with JS disabled.
const expanded = ref<boolean>();
function syncExpanded() {
  expanded.value = details.value?.open;
}
onMounted(syncExpanded);
const titleId = useId();
const progressId = useId();
</script>
<template>
  <details ref="details" class="public-topic" :open="initiallyOpen" @toggle="syncExpanded">
    <summary
      class="public-topic__toggle"
      :aria-expanded="expanded"
      :aria-labelledby="titleId"
      :aria-describedby="progress ? progressId : undefined"
    >
      <span class="s-label public-topic__tag">{{ topic.tag }}</span>
      <span class="public-topic__text">
        <span :id="titleId" class="public-topic__title">{{ topic.title }}</span>
        <span v-if="topic.summary" class="public-topic__summary">{{ topic.summary }}</span>
      </span>
      <span class="public-topic__meta">
        <span v-if="topic.effort.minutes" class="public-topic__time">{{
          $t("lesson.minutes", { n: $n(topic.effort.minutes) })
        }}</span>
        <span
          v-if="progress"
          :id="progressId"
          :title="
            $t('topic.lessonsRead', {
              read: $n(progress.readCount),
              total: $n(progress.lessonCount),
            })
          "
        >
          <UiMastery :level="progress.level" size="sm" />
          <span class="s-sr">{{
            $t("topic.lessonsRead", {
              read: $n(progress.readCount),
              total: $n(progress.lessonCount),
            })
          }}</span>
        </span>
      </span>
      <UiIcon class="public-topic__chevron" name="chevron-right" :size="16" />
    </summary>
    <div class="public-topic__lessons">
      <UiTopicObjectives
        v-if="topic.objectives.length"
        class="public-topic__objectives"
        :objectives="topic.objectives"
      />
      <UiLessonList v-if="topic.lessons.length" :lessons="topic.lessons" />
      <p v-else class="s-muted">{{ $t("topic.empty") }}</p>
    </div>
  </details>
</template>
<style scoped>
.public-topic {
  --tag-width: var(--s-10);
  --column-gap: var(--s-3);
}
.public-topic__toggle {
  display: grid;
  grid-template-columns: var(--tag-width) minmax(0, 1fr) auto auto;
  align-items: center;
  column-gap: var(--column-gap);
  padding: var(--s-3) var(--s-2);
  list-style: none;
  cursor: pointer;
}
.public-topic__toggle::-webkit-details-marker {
  display: none;
}
.public-topic__toggle:hover {
  background: var(--s-sunken);
}
.public-topic__tag {
  min-width: var(--tag-width);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.public-topic__text {
  display: grid;
  gap: var(--s-1);
  min-width: 0;
}
.public-topic__title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: var(--s-text-lg);
  font-weight: 600;
  line-height: 1.3;
}
.public-topic__summary {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.public-topic__summary,
.public-topic__objectives {
  font-size: var(--s-text-sm);
  color: var(--s-ink-3);
}
.public-topic__meta {
  display: flex;
  align-items: center;
  gap: var(--s-3);
}
.public-topic__time {
  color: var(--s-ink-3);
  font: 500 var(--s-text-2xs) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
  white-space: nowrap;
}
.public-topic__chevron {
  grid-column: -2;
  color: var(--s-ink-3);
}
.public-topic[open] .public-topic__chevron {
  rotate: 90deg;
}
.public-topic__lessons {
  padding: 0 var(--s-2) var(--s-3) calc(var(--s-2) + var(--tag-width) + var(--column-gap));
}
@container s-main (max-width: 34rem) {
  .public-topic {
    --tag-width: var(--s-8);
    --column-gap: var(--s-2);
  }
  .public-topic__lessons {
    padding-inline: var(--s-2);
  }
}
</style>
