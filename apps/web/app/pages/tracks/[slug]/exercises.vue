<script setup lang="ts">
import type { PracticeView } from "../../../ui-types/exercise";
import type { WorkspaceGraph } from "../../../composables/useTrackPages";
import { privateTrackPath } from "../../../../shared/locale";

definePageMeta({ layout: "app", trackExercises: true });
const props = defineProps<{ graph: WorkspaceGraph }>();
// The graph must be read again after an attempt. Carry only list controls
// through a visit to an individual exercise, scoped to this reader and Track.
const practice = useTemplateRef("practice");
const { locale } = useI18n();
const key = trackGraphKey(props.graph.track.id, locale.value, useUserSession().user.value?.id);
const previous = useState<{ key: string; view: PracticeView } | undefined>("practice-return");
const initial = previous.value?.key === key ? previous.value.view : undefined;
onMounted(() => {
  previous.value = undefined;
});
onBeforeRouteLeave((to) => {
  if (practice.value && /\/exercises\/[^/]+$/.test(to.path)) {
    previous.value = { key, view: practice.value.snapshot() };
  }
});
useStudyOutline(() => ({
  slug: props.graph.track.slug,
  title: props.graph.track.title,
  topics: props.graph.topics,
  edges: props.graph.edges.map((edge) => ({ from: edge.fromTopicId, to: edge.toTopicId })),
  programme: props.graph.programme,
}));
</script>
<template>
  <UiTrackPractice
    v-if="graph.exercises.length"
    ref="practice"
    :initial="initial"
    :track="graph.track.slug"
    :exercises="graph.exercises"
  />
  <UiEmptyState v-else :title="$t('trackPractice.empty')" icon="exercise">
    <template #actions>
      <UiButton :to="privateTrackPath(graph.track.slug, locale)" icon="arrow-left">
        {{ $t("track.backToProgramme") }}
      </UiButton>
    </template>
  </UiEmptyState>
</template>
