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
    screen: "story",
    component: "UiStory",
    note: "Seven chapters cover the launch, the product, the first learners and a proposed team pilot. The exhibits include a working connection URL and the API change in PR #289.",
  },
  {
    screen: "public-profile",
    component: "UiPublicProfile",
    note: "A Public Profile with its activity and Public Tracks.",
  },
  {
    screen: "public-track",
    component: "UiPublicTrack",
    note: "A Public Track with its outline and sources.",
  },
  {
    screen: "legal",
    component: "UiLegalDocument",
    note: "The Terms of Use and the Publishing rules.",
  },
];
const started = ref(false);
const heatmap = specimenProfile.heatmap;
</script>
<template>
  <ShowcaseSection id="public" title="Public pages" :index="15" :screens="publicScreens">
    <template #lead
      >What a visitor sees without signing in: a Public Profile and the Public Tracks on
      it.</template
    >
    <ShowcaseSpecimen
      id="specimen-invite-story"
      label="Invite Track"
      note="A visitor can read the story and enter a personal code."
    >
      <UiInviteStory
        title="Query planning"
        description="Read and compare query plans."
        :author="{ login: 'postgres', name: 'Alex', avatarUrl: null }"
        language="en"
      />
    </ShowcaseSpecimen>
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
      id="specimen-start-track-button"
      label="Start Track button"
      note="Start a Track or continue studying"
    >
      <UiStartTrackButton
        :started="started ? { hash: '#public' } : undefined"
        @start="started = true"
      />
      <UiStartTrackButton busy />
      <UiStartTrackButton disabled />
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
      note="Pinned on a Public Profile, and with its Owner in a list of Tracks"
      layout="grid"
    >
      <UiTrackCard
        title="Node.js runtime internals"
        :to="{ hash: '#public' }"
        description="From the call stack to production profiling: how Node.js spends time and memory."
        :topics="12"
        pinned
        :lessons="31"
        updated="3 days ago"
      />
      <UiTrackCard
        title="Node.js internals for SRE"
        :to="{ hash: '#public' }"
        :owner="{ login: 'lena', name: 'Lena Orlova', to: { hash: '#public' } }"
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
