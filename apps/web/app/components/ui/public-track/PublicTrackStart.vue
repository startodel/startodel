<script setup lang="ts">
import { isTopicComplete } from "@startodel/core";
import type { PublicTrackTopic, PublicTrackViewer, TopicProgress } from "../../../ui-types/track";

const props = defineProps<{
  index: number;
  title: string;
  viewer: PublicTrackViewer;
  topics: PublicTrackTopic[];
  lessonCount: number;
  progress?: TopicProgress[];
}>();
const { t } = useI18n();
const countArgs = useCountArgs();
const actions = useTemplateRef<HTMLElement>("actions");
defineExpose({ actions });
const copy = computed(() => {
  if (props.viewer.role === "owner")
    return { title: t("public.start.ownerTitle"), lead: t("public.start.ownerLead") };
  if (props.viewer.started)
    return { title: t("public.start.startedTitle"), lead: t("public.start.startedLead") };
  return { title: t("public.start.title"), lead: t("public.start.lead") };
});
const pitch = computed(() => props.viewer.role !== "owner" && !props.viewer.started);
const completed = computed(() => {
  const completedSlugs = new Set(
    props.progress?.filter(isTopicComplete).map((topic) => topic.slug),
  );
  return props.topics.filter((topic) => completedSlugs.has(topic.slug)).length;
});
const levels = computed(() => {
  if (!props.viewer.started || !props.progress?.length) return [];
  const bySlug = new Map(props.progress.map((row) => [row.slug, row.level]));
  return props.topics.map((topic) => bySlug.get(topic.slug) ?? 0);
});
</script>
<template>
  <UiChapter
    id="start"
    ground="copper"
    :index="index"
    :kicker="$t('public.start.kicker')"
    :title="copy.title"
    :lead="copy.lead"
  >
    <UiFacts v-if="pitch" signal="live" :columns="3" :label="$t('public.start.kicker')">
      <UiFact :title="$t('public.start.copy')" icon="track">{{
        $t("public.start.copyText", {
          topics: $t("count.topics", countArgs(topics.length)),
          lessons: $t("count.lessons", countArgs(lessonCount)),
        })
      }}</UiFact>
      <UiFact :title="$t('public.start.progress')" icon="progress">{{
        $t("public.start.progressText")
      }}</UiFact>
      <UiFact :title="$t('public.start.adapt')" icon="plug">{{
        $t("public.start.adaptText")
      }}</UiFact>
    </UiFacts>
    <UiCard v-else-if="levels.length">
      <UiTrackStrip :title="title" :levels="levels" :completed="completed" />
    </UiCard>
    <div ref="actions" class="s-cluster"><slot /></div>
  </UiChapter>
</template>
