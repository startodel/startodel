<script setup lang="ts">
import { privateTrackPath } from "../../../shared/locale";
import type { BoardTopic, TopicState } from "../../ui-types/board";
import type { LinkTarget } from "../../ui-types/nav";
import type { TranslationNotice } from "../../ui-types/reading";
const props = defineProps<{
  details: {
    topic: {
      title: string;
      slug: string;
      summary?: string | null;
      objectives?: string[];
      lang?: string;
    };
    mastery: { level: number };
    lessons: { id: string; title: string; readAt: string | null; lang?: string }[];
    prerequisites: { id: string; title: string; lang?: string }[];
    dependents: { id: string; title: string; lang?: string }[];
  };
  translation?: TranslationNotice;
  /** On the standalone page the Topic card carries the page heading. */
  page?: boolean;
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
  <div class="s-split" style="--s-aside: 22rem">
    <section class="s-stack" style="--s-gap: var(--s-5)" aria-live="polite">
      <UiTranslationBanner v-if="translation" v-bind="translation" />
      <UiTopicCard
        :title="details.topic.title"
        :page="page"
        :summary="details.topic.summary"
        :level="details.mastery.level"
        :tag="selected?.tag"
        :state="state"
        :lang="details.topic.lang"
        :lessons="{ read: lessons.filter((l) => l.read).length, total: lessons.length }"
      >
        <template v-if="details.topic.objectives?.length" #default>
          <UiTopicObjectives :objectives="details.topic.objectives" :lang="details.topic.lang" />
        </template>
      </UiTopicCard>
      <section v-if="lessons.length" class="s-stack" style="--s-gap: var(--s-3)">
        <UiSectionHeading :title="$t('topic.lessons')" :count="lessons.length" />
        <UiLessonList :lessons="lessons" />
      </section>
      <UiEmptyState v-else :title="$t('topic.empty')" icon="lesson" compact />
    </section>
    <aside class="s-stack" style="--s-gap: var(--s-6)">
      <section class="s-stack" style="--s-gap: var(--s-3)">
        <UiSectionHeading :title="$t('topic.path')" />
        <dl class="path">
          <div v-for="group in ['prerequisites', 'dependents'] as const" :key="group">
            <dt>
              {{ group === "prerequisites" ? $t("topic.prerequisites") : $t("topic.dependents") }}
            </dt>
            <dd>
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
                <UiMastery
                  v-if="parts.has(topic.id)"
                  :level="parts.get(topic.id)!.level"
                  show="bars"
                  size="sm"
                />
                <UiIcon name="chevron-right" :size="14" class="path__go" />
              </NuxtLinkLocale>
              <span v-if="!details[group].length" class="s-muted">{{
                group === "prerequisites" ? $t("topic.entry") : $t("topic.end")
              }}</span>
            </dd>
          </div>
        </dl>
      </section>
      <slot name="sources" />
    </aside>
  </div>
</template>
<style scoped>
.path {
  display: grid;
  gap: var(--s-4);
}
.path dt {
  margin-bottom: var(--s-2);
  font: 500 var(--s-text-2xs) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--s-ink-3);
}
.path dd {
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
  color: var(--s-ink-3);
}
</style>
