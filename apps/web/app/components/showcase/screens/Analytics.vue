<script setup lang="ts">
import { useSampleAnalytics } from "../sample-analytics";
import { screenPath, sampleTrack, sampleTrackPages } from "../sample";
defineProps<{ state?: string }>();
const { overview, detail } = useSampleAnalytics();
const path = screenPath("analytics");
const route = useRoute();
const selected = computed(() => {
  const learner = overview.learners.find((row) => row.id === route.query.learner) ?? detail.learner;
  return learner.id === detail.learner.id
    ? detail
    : {
        ...detail,
        learner,
        topics: [{ ...detail.topics[0]!, read: learner.read, mastery: learner.mastery ?? 0 }],
        answers: [],
      };
});
</script>
<template>
  <ShowcaseApp :crumbs="[{ label: $t('analytics.title') }]">
    <UiTrackNavigation :links="sampleTrackPages" page="analytics" :track-title="sampleTrack.title">
      <UiLearnerAnalytics v-if="state === 'learner'" :detail="selected" :back-to="path" />
      <UiAuthorAnalytics
        v-else
        :data="overview"
        :learner-to="(learner) => ({ path, query: { state: 'learner', learner } })"
      />
    </UiTrackNavigation>
  </ShowcaseApp>
</template>
