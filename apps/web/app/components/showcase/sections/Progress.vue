<script setup lang="ts">
import { screenPath, sampleMasteryCounts, sampleBoardTopics } from "../sample";
import {
  sampleTrackProgress,
  sampleProgress,
  sampleProgressEmpty,
  sampleProgressTopics,
} from "../sample-specimens";
const indexTag = useIndexTag();
const sampleTopics = sampleBoardTopics(indexTag);
const progressScreens = [
  {
    screen: "progress",
    component: "UiProgressOverview",
    note: "The Progress page: the summary, Mastery by level, Tracks and the Topics table.",
  },
];
const progressTopics = sampleProgressTopics(sampleTopics);
const progress = sampleProgress(progressTopics);
</script>
<template>
  <ShowcaseSection id="progress" title="Progress" :index="13" :screens="progressScreens">
    <template #lead
      >What the learner has studied, in numbers. Reading every Lesson completes a Topic.</template
    >
    <ShowcaseSpecimen
      id="specimen-progress-summary"
      label="Progress summary"
      note="With study behind it, and before the first Lesson"
      layout="stack"
    >
      <div class="state">
        <p class="s-label">With study behind it</p>
        <UiProgressSummary :data="progress" />
      </div>
      <div class="state">
        <p class="s-label">Before the first Lesson</p>
        <UiProgressSummary :data="sampleProgressEmpty" />
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-track-progress" label="Track progress" layout="block">
      <UiTrackProgress :data="sampleTrackProgress" :example-to="screenPath('lesson')" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-progress-topics"
      label="Progress topics"
      note="Every header sorts. Eight Topics to a page, and Topics without a review date stay last"
      layout="block"
    >
      <UiProgressTopics :topics="progressTopics" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-progress-topics-empty"
      label="Progress topics · empty"
      layout="block"
    >
      <UiProgressTopics :topics="[]" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-practice-queue" label="Practice queue · empty" layout="block">
      <UiPracticeQueue :queue="{ timeZone: 'UTC', due: [], upcoming: [] }" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-mastery-histogram" label="Mastery histogram" layout="grid">
      <UiMasteryHistogram :counts="sampleMasteryCounts" />
      <UiMasteryHistogram :counts="[0, 0, 0, 0, 0]" label="No Topics yet" />
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
.state {
  display: grid;
  gap: var(--s-3);
  align-content: start;
  min-width: 0;
}
</style>
