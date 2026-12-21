<script setup lang="ts">
import type { WorkspaceGraph } from "../../../composables/useTrackPages";
import type { LearnerCounts } from "../../../ui-types/analytics";
import type { InviteCodeRow, TrackPageLinks } from "../../../ui-types/track";
const indexTag = useIndexTag();

definePageMeta({ layout: "app" });
const props = defineProps<{
  graph: WorkspaceGraph;
  summary?: {
    view: {
      links: TrackPageLinks;
      codes?: InviteCodeRow[];
      learners?: LearnerCounts;
      audit: Awaited<ReturnType<typeof useTrackAudit>>["data"]["value"];
      auditLoading: boolean;
      analyticsLoading: boolean;
      failed: boolean;
    };
    load: () => void;
  };
}>();
const data = toRef(props, "graph");
const route = useRoute();
// The graph already supplies the programme, next Lesson and exercise outcomes.
// Fetch only supplementary navigation after the client can display the Track.
const progress = useLazyFetch(
  () => `/api/tracks/${encodeURIComponent(String(route.params.slug))}/programme-progress`,
  {
    server: false,
  },
);
const topics = computed(
  () =>
    data.value?.topics.map(({ id, title, level, readCount, lessonCount, blocked }, i) => ({
      id,
      title,
      level,
      readCount,
      lessonCount,
      blocked,
      tag: indexTag("topic", i + 1),
    })) ?? [],
);
const edges = computed(
  () => data.value?.edges.map((e) => ({ from: e.fromTopicId, to: e.toTopicId })) ?? [],
);
const selected = useTrackTopicSelection(topics, () => data.value?.nextTopicId);
const {
  data: details,
  error: topicError,
  refresh: retryTopic,
} = await useTopicDetails(
  selected,
  computed(() => data.value?.track.slug),
  computed(() => data.value?.readingLanguage),
);
const topicNotice = computed(() => {
  const topic = details.value?.topic;
  const track = data.value?.track;
  if (!topic || !track) return;
  return translationNotice(
    topic.translation,
    originalReadingLink(
      topic.translation,
      topic.language,
      data.value?.readingLanguage,
      track.availableLanguages,
      { path: "/tracks/" + track.slug, query: { topic: topic.id, language: topic.language } },
    ),
  );
});
</script>
<template>
  <UiTrackOverview
    v-model:selected="selected"
    :track="data.track"
    :topics="topics"
    :programme="data?.programme"
    :exercises="data?.exercises"
    :edges="edges"
    :details="details"
    :topic-failed="!!topicError"
    :next-action="data?.nextAction"
    :topic-translation="topicNotice"
    @retry-topic="retryTopic()"
  >
    <template #progress>
      <UiTrackProgress
        :data="progress.data.value ?? undefined"
        :next-lesson="data?.nextAction?.kind === 'lesson' ? data.nextAction.lessonId : undefined"
        :failed="!!progress.error.value"
        @load="progress.refresh()"
      />
    </template>
    <template v-if="summary" #summary>
      <UiTrackAuthorSummary v-bind="summary.view" @expand="summary.load" @retry="summary.load" />
    </template>
  </UiTrackOverview>
</template>
