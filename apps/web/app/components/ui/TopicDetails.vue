<script setup lang="ts">
import { privateTrackPath } from "../../../shared/locale";
import type { BoardTopic, TopicState } from "../../ui-types/board";
import type { LinkTarget } from "../../ui-types/nav";
import type { TranslationNotice } from "../../ui-types/reading";
import type { TopicDetails } from "../../ui-types/topic";
const props = defineProps<{
  details: TopicDetails;
  translation?: TranslationNotice;
  /** On the standalone page the Topic card carries the page heading. */
  page?: boolean;
  /** The programme row already names this Topic and carries its state. */
  inline?: boolean;
  nextLesson?: string;
  track?: string;
  board?: BoardTopic[];
  selected?: BoardTopic;
  state?: TopicState;
  /** Where a Lesson opens. Defaults to the Owner's Lesson page. */
  lessonTo?: (lessonId: string) => LinkTarget;
  /** Where a Topic of the signal path opens. Defaults to the Track board or the Topic page. */
  topicTo?: (topicId: string) => LinkTarget;
}>();
const parts = computed(() => new Map(props.board?.map((t) => [t.id, t])));
const pathGroups = computed(() =>
  props.inline ? (["prerequisites"] as const) : (["prerequisites", "dependents"] as const),
);
const lessons = computed(() =>
  props.details.lessons.map((l) => ({
    id: l.id,
    title: l.title,
    lang: l.lang,
    read: !!l.readAt,
    to: props.lessonTo?.(l.id) ?? { path: "/lessons/" + l.id, query: { track: props.track } },
  })),
);
function topicLink(id: string): LinkTarget {
  return (
    props.topicTo?.(id) ??
    (props.track && parts.value.has(id)
      ? { path: privateTrackPath(props.track), query: { topic: id } }
      : "/topics/" + id)
  );
}
</script>
<template>
  <div
    class="s-split"
    :class="{ 's-topic-inline': inline }"
    :style="{ '--s-aside': inline ? 'var(--track-column)' : '22rem' }"
  >
    <section class="s-stack" style="--s-gap: var(--s-5)" aria-live="polite">
      <UiTranslationBanner v-if="translation" v-bind="translation" />
      <UiTopicCard
        v-if="!inline || details.topic.summary || details.topic.objectives?.length"
        :title="details.topic.title"
        :page="page"
        :inline="inline"
        :summary="details.topic.summary"
        :level="details.mastery.level"
        :tag="inline ? undefined : selected?.tag"
        :state="inline ? undefined : state"
        :lang="details.topic.lang"
        :lessons="{ read: lessons.filter((l) => l.read).length, total: lessons.length }"
      >
        <template v-if="details.topic.objectives?.length" #default>
          <UiTopicObjectives
            :objectives="details.topic.objectives"
            :lang="details.topic.lang"
            :collapsible="inline"
          />
        </template>
      </UiTopicCard>
      <section v-if="lessons.length" class="s-stack" style="--s-gap: var(--s-3)">
        <UiSectionHeading :title="$t('topic.lessons')" :count="lessons.length" />
        <UiLessonList :lessons="lessons" :current="nextLesson" />
      </section>
      <UiEmptyState v-else :title="$t('topic.empty')" icon="lesson" compact />
    </section>
    <aside
      v-if="!inline || details.prerequisites.length || $slots.sources"
      class="s-stack"
      style="--s-gap: var(--s-6)"
    >
      <section
        v-if="!inline || details.prerequisites.length"
        class="s-stack"
        style="--s-gap: var(--s-3)"
      >
        <UiSectionHeading :title="inline ? $t('topic.prerequisites') : $t('topic.path')" />
        <component :is="inline ? 'div' : 'dl'" class="path">
          <div v-for="group in pathGroups" :key="group">
            <dt v-if="!inline">
              {{ group === "prerequisites" ? $t("topic.prerequisites") : $t("topic.dependents") }}
            </dt>
            <component :is="inline ? 'div' : 'dd'" class="path__items">
              <NuxtLinkLocale
                v-for="topic in details[group]"
                :key="topic.id"
                class="path__topic"
                :to="topicLink(topic.id)"
              >
                <span v-if="parts.has(topic.id)" class="s-label">{{
                  parts.get(topic.id)?.tag
                }}</span>
                <span class="path__title" :lang="topic.lang">{{ topic.title }}</span>
                <UiMasteryRing
                  v-if="parts.has(topic.id)"
                  :level="parts.get(topic.id)!.level"
                  size="sm"
                />
                <UiIcon name="chevron-right" :size="14" class="path__go" />
              </NuxtLinkLocale>
              <span v-if="!details[group].length" class="s-muted">{{
                group === "prerequisites" ? $t("topic.entry") : $t("topic.end")
              }}</span>
            </component>
          </div>
        </component>
      </section>
      <slot name="sources" />
    </aside>
  </div>
</template>
<style scoped>
.s-split.s-topic-inline {
  gap: var(--s-5) var(--s-6);
}
@container s-main (min-width: 60rem) {
  .s-topic-inline > section:only-child {
    grid-column: 1 / -1;
  }
  .s-topic-inline > section.s-stack:not(:only-child) {
    display: contents;
  }
  .s-topic-inline > section > :is(.s-topic, .s-notice) {
    grid-column: 1 / -1;
  }
}
.path {
  display: grid;
  gap: var(--s-4);
}
.path dt {
  margin-bottom: var(--s-2);
  font: 500 var(--s-text-xs) / 1.3 var(--s-font-mono);
  color: var(--s-muted);
}
.path__items {
  display: grid;
  gap: var(--s-1);
  font-size: var(--s-text-sm);
}
.path__topic {
  display: flex;
  align-items: center;
  gap: var(--s-3);
  min-height: var(--s-control-lg);
  padding: var(--s-2) var(--s-3);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-sm);
  background: var(--s-raised);
  font-weight: 600;
  text-align: left;
  color: var(--s-ink);
  text-decoration: none;
}
.path__topic:hover {
  border-color: var(--s-ink);
}
.path__title {
  flex: 1;
  overflow-wrap: anywhere;
}
.path__go {
  color: var(--s-muted);
}
</style>
