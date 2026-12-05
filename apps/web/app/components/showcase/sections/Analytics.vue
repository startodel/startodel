<script setup lang="ts">
import { useSampleAnalytics } from "../sample-analytics";
const { overview } = useSampleAnalytics();
const screens = [
  {
    screen: "analytics",
    component: "UiAuthorAnalytics",
    note: "Direct Forks, learning activity and first-attempt accuracy.",
  },
  {
    screen: "analytics",
    component: "UiLearnerAnalytics",
    note: "One learner’s results and Lesson edits.",
  },
];
</script>
<template>
  <ShowcaseSection id="analytics" title="Author Analytics" :index="17" :screens="screens">
    <ShowcaseSpecimen id="specimen-learner-counts" label="UiLearnerCounts" layout="block"
      ><UiLearnerCounts :counts="overview.counts"
    /></ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-learner-funnel" label="UiLearnerFunnel" layout="block"
      ><UiLearnerFunnel :steps="overview.topics"
    /></ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-drop-off-list" label="UiDropOffList" layout="block"
      ><UiDropOffList :items="[]"
    /></ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-mastery-stats" label="UiMasteryStats" layout="block"
      ><UiMasteryStats :topics="overview.topics"
    /></ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-learner-table" label="UiLearnerTable" layout="block"
      ><UiLearnerTable :learners="overview.learners"
    /></ShowcaseSpecimen>
  </ShowcaseSection>
</template>
