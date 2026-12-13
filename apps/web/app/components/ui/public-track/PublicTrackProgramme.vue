<script setup lang="ts">
import type { PublicTrackTopic, TopicProgress } from "../../../ui-types/track";

/** Every Topic of the Track in study order. A Topic opens to its Lessons, which anyone can read. */
const props = defineProps<{
  index: number;
  topics: PublicTrackTopic[];
  progress?: TopicProgress[];
  /** The Topic pressed on the Track Graph. */
  selected?: string;
}>();
const progressBySlug = computed(() => new Map(props.progress?.map((row) => [row.slug, row])));
const initialTopic = computed(
  () =>
    props.topics.find(({ slug }) => {
      const progress = progressBySlug.value.get(slug);
      return progress && progress.readCount > 0 && progress.readCount < progress.lessonCount;
    }) ?? props.topics[0],
);
</script>
<template>
  <UiChapter
    id="programme"
    :index="index"
    :kicker="$t('public.syllabus')"
    :title="$t('public.programme.title')"
    :lead="$t('public.programme.lead')"
  >
    <section :aria-label="$t('public.syllabus')">
      <ol v-if="topics.length" class="s-public-programme">
        <li
          v-for="topic in topics"
          :id="'topic-' + topic.id"
          :key="topic.id"
          class="s-public-programme__topic"
          :class="{ 'is-selected': selected === topic.id }"
        >
          <UiPublicTopicRow
            :topic="topic"
            :initially-open="topic.id === initialTopic?.id"
            :progress="progressBySlug.get(topic.slug)"
          />
        </li>
      </ol>
      <UiEmptyState v-else :title="$t('track.empty')" icon="track" compact />
    </section>
  </UiChapter>
</template>
<style scoped>
.s-public-programme {
  display: grid;
  gap: var(--s-3);
}
.s-public-programme__topic {
  background: var(--s-raised);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  padding-inline: var(--s-2);
  scroll-margin-block-start: 4.5rem;
}
.s-public-programme__topic:is(.is-selected, :target) {
  box-shadow: inset 3px 0 var(--s-copper);
}
</style>
