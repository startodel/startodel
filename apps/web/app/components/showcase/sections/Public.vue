<script setup lang="ts">
import { specimenProfile } from "../public-profile";
import { sampleHeatmapEmpty } from "../sample-specimens";
const publicScreens = [
  {
    screen: "landing",
    component: "UiLanding",
    note: "The landing page of a signed-out visitor.",
  },
  {
    screen: "public-profile",
    component: "UiPublicProfile",
    note: "A Public Profile with its activity and Public Tracks.",
  },
  {
    screen: "public-track",
    component: "UiPublicTrack",
    note: "A Public Track with its outline, sources and Forks.",
  },
  {
    screen: "legal",
    component: "UiLegalDocument",
    note: "The Terms of Use and the Publishing rules.",
  },
];
const forked = ref(false);
const heatmap = specimenProfile.heatmap;
</script>
<template>
  <ShowcaseSection id="public" title="Public pages" :index="15" :screens="publicScreens">
    <template #lead
      >What a visitor sees without signing in: a Public Profile and the Public Tracks on
      it.</template
    >
    <ShowcaseSpecimen
      id="specimen-activity-heatmap"
      label="Activity heatmap"
      note="A year of study by day, in UTC. Arrow keys move between days"
      layout="stack"
    >
      <div class="state">
        <p class="s-label">A year of study</p>
        <UiActivityHeatmap :activity="heatmap" />
      </div>
      <div class="state">
        <p class="s-label">No activity yet</p>
        <UiActivityHeatmap :activity="sampleHeatmapEmpty" />
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-forked-from"
      label="Forked from"
      note="Plain text once the source is no longer public"
    >
      <UiForkedFrom login="mkarpov" slug="node-internals" :to="{ hash: '#public' }" />
      <UiForkedFrom login="mkarpov" slug="node-internals" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-fork-button"
      label="Fork button"
      note="A Public Track can be forked once"
    >
      <UiForkButton
        :count="14 + (forked ? 1 : 0)"
        :forked="forked ? { hash: '#public' } : undefined"
        :count-to="{ hash: '#public' }"
        @fork="forked = true"
      />
      <UiForkButton :count="0" busy />
      <UiForkButton :count="3" disabled />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-stream-overlay"
      label="Stream overlay"
      note="The same plate as /overlay, dark and without site chrome. Built for a 1920×1080 capture."
      layout="block"
      flush
    >
      <UiStreamOverlay />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-track-card"
      label="Track card"
      note="Pinned on a Public Profile, and with its Owner in a list of Forks"
      layout="grid"
    >
      <UiTrackCard
        title="Node.js runtime internals"
        :to="{ hash: '#public' }"
        description="From the call stack to production profiling: how Node.js spends time and memory."
        :topics="12"
        pinned
        :lessons="31"
        :forks="14"
        updated="3 days ago"
      />
      <UiTrackCard
        title="Node.js internals for SRE"
        :to="{ hash: '#public' }"
        :owner="{ login: 'lena', name: 'Lena Orlova', to: { hash: '#public' } }"
        :forks="0"
        updated="last week"
      />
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
