<script setup lang="ts">
import { BOARD_SIZES, topicStates } from "../../../ui-types/board";
import {
  sampleEdges,
  sampleTopicDetails,
  sampleBoardTopics,
  sampleTrack,
  sampleTrackPages,
  sampleTrackRows,
  sampleTracks,
} from "../sample";
import { sampleContentAudit, sampleSourcesLong, useSampleInviteCodes } from "../sample-specimens";
const indexTag = useIndexTag();
const sampleTopics = sampleBoardTopics(indexTag);
const boardScreens = [
  {
    screen: "track",
    component: "UiTrackAuthorSummary",
    note: "Content Audit, learner activity and Invite Code counts on the Owner’s board.",
  },
  {
    screen: "track",
    component: "UiTrackExercise",
    note: "Select Track Exercise to try the full editor and Run tests.",
  },
  {
    screen: "track",
    component: "UiTrackOverview",
    note: "The Programme, board and selected Topic.",
  },
  {
    screen: "track",
    component: "UiTrackWorkspace",
    note: "The Track header, actions and Programme and Exercises links.",
  },
  {
    screen: "track",
    component: "UiTrackPractice",
    note: "Open Exercises to see the queue and the full list.",
  },
  {
    screen: "track",
    component: "UiTopicOverview",
    note: "A Topic on its own page, for a link that names the Topic alone.",
  },
];
const { push: notify } = useToast();
const language = ref("Go");
const { title: trackTitle, sources: trackSources } = sampleTrack;
const boardTopics = sampleTopics.slice(0, 8);
const boardIds = new Set(boardTopics.map((t) => t.id));
const boardEdges = sampleEdges.filter((e) => boardIds.has(e.from) && boardIds.has(e.to));
const states = topicStates(sampleTopics, sampleEdges);
const selectedTopic = ref<string | undefined>("t04");
// The Topic the Track page shows in its details panel, with its neighbours on the board.
const detailsTopic = sampleTopics.find((t) => t.id === "t04")!;
const detailsState = states.get("t04");
const topicDetails = sampleTopicDetails(detailsTopic.id)!;
const topicDetailsNew = {
  topic: {
    id: "profiling",
    title: "Profiling in production",
    slug: "node/profiling-production",
    summary: "A CPU profile shows where a running service spends its time.",
  },
  mastery: { level: 0 },
  lessons: [],
  prerequisites: [{ id: "t09", title: "Memory leaks and heap snapshots" }],
  dependents: [],
};
const partSize = {
  width: BOARD_SIZES.regular.nodeWidth + "px",
  height: BOARD_SIZES.regular.nodeHeight + "px",
};
const partOf = (level: number) => sampleTopics.find((t) => t.level === level)!;
const blockedTopic = sampleTopics.find((t) => states.get(t.id) === "blocked")!;
const readyTopic = sampleTopics.find((t) => states.get(t.id) === "ready")!;
const invites = useSampleInviteCodes();
const visibilityOpen = ref(false);
const visibilityAgree = ref(false);
const leaveOpen = ref(false);
const leavePrivateOpen = ref(false);
const {
  language: trackLanguage,
  options: trackLanguages,
  filtered: tracksShown,
} = useTrackLanguageFilter(() => sampleTracks, false);
const oneLanguageCount = sampleTracks.filter((t) => t.language === "en").length;
const oneLanguage = [
  { value: "*", label: "All languages" },
  { value: "en", label: "EN" },
];
const savedLanguage = ref("en");
function saveLanguage(tag: string) {
  savedLanguage.value = tag;
  notify({ tone: "success", title: "Track language saved", text: tag });
}
</script>
<template>
  <ShowcaseSection id="board" title="Track board" :index="10" :screens="boardScreens">
    <template #lead>
      Follow the arrows from prerequisites to the Topics they unlock. Each path leaves and enters a
      card horizontally. The map and the workspace share the same ports and curves.
    </template>
    <ShowcaseSpecimen id="specimen-track-navigation" label="UiTrackNavigation" layout="block">
      <UiTrackNavigation page="track" :links="sampleTrackPages" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-topic-part"
      label="Topic part · states"
      note="Tab to the selected Topic to see the focus ring outside its copper outline."
    >
      <div :style="partSize"><UiTopicPart :topic="partOf(4)" state="complete" readonly /></div>
      <div :style="partSize"><UiTopicPart :topic="partOf(2)" state="complete" readonly /></div>
      <div :style="partSize"><UiTopicPart :topic="readyTopic" state="ready" readonly /></div>
      <div :style="partSize"><UiTopicPart :topic="blockedTopic" state="blocked" readonly /></div>
      <div :style="partSize"><UiTopicPart :topic="partOf(3)" state="complete" selected /></div>
      <div :style="partSize"><UiTopicPart :topic="partOf(1)" state="outline" readonly /></div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-track-board"
      label="Track board"
      note="Pan, zoom, select. The minimap appears once part of the board is out of view. A narrow container starts on the list, and the switch brings the board back"
      layout="block"
    >
      <UiTrackBoard
        v-model:selected="selectedTopic"
        :topics="sampleTopics"
        :edges="sampleEdges"
        label="Node.js runtime internals board"
        height="24rem"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-track-map"
      label="Track map"
      note="A still board rendered on the server, here in outline for a Public Track"
      layout="block"
      surface="grid"
    >
      <UiTrackMap
        :topics="boardTopics"
        :edges="boardEdges"
        label="The first eight Topics of a Public Track"
        :flow="false"
        compact
        outline
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-track-list" label="Track list and legend" layout="stack">
      <UiTrackList
        v-model:selected="selectedTopic"
        :topics="boardTopics"
        :edges="boardEdges"
        label="Topics in study order"
      />
      <UiTrackLegend :topics="sampleTopics" :edges="sampleEdges" keys />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-topic-card" label="Topic card" layout="grid">
      <UiTopicCard
        title="Timers and scheduling"
        :tag="indexTag('topic', 4)"
        slug="node/timers"
        :level="2"
        state="complete"
        :lessons="{ read: 3, total: 3 }"
        due="Review in 2 days"
        :after="[indexTag('topic', 2)]"
      />
      <UiTopicCard
        title="Streams and backpressure"
        :tag="indexTag('topic', 6)"
        :level="0"
        state="ready"
        :lessons="{ read: 0, total: 0 }"
        :after="[indexTag('topic', 2), indexTag('topic', 5)]"
        :to="{ hash: '#board' }"
      />
      <UiTopicCard
        title="Profiling in production"
        :tag="indexTag('topic', 12)"
        :level="0"
        state="blocked"
        :after="[indexTag('topic', 9), indexTag('topic', 11)]"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-topic-details"
      label="Topic details"
      note="Open the question mark beside Mastery to read the requirement for that level."
      layout="stack"
    >
      <div class="state">
        <p class="s-label">On the Track page</p>
        <UiTopicDetails
          :details="topicDetails"
          :board="sampleTopics"
          :selected="detailsTopic"
          :state="detailsState"
        >
          <template #sources><UiTrackSources :sources="trackSources" /></template>
        </UiTopicDetails>
      </div>
      <div class="state">
        <p class="s-label">On its own page, before the first Lesson</p>
        <UiTopicDetails page :details="topicDetailsNew" />
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-track-strip"
      label="Track strip"
      note="One Mastery level per Topic in study order"
      layout="stack"
    >
      <UiTrackStrip
        v-for="t in sampleTracks"
        :key="t.id"
        :title="t.title"
        :levels="t.levels"
        :completed="t.complete"
        :note="'Updated ' + t.updated"
        :to="{ hash: '#board' }"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-track-rows"
      label="Track rows"
      note="The Owner's Tracks with their completion and a language filter, as on the Dashboard"
      layout="block"
    >
      <UiTrackRows :tracks="sampleTrackRows" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-track-visibility"
      label="Track visibility"
      note="The dialog that publishes a Track. The first time it asks to accept the Publishing rules and the Terms of Use"
    >
      <UiButton icon="globe" @click="visibilityOpen = true">Publish the Track</UiButton>
      <UiTrackVisibility
        v-model:open="visibilityOpen"
        v-model:agree="visibilityAgree"
        current="private"
        @save="visibilityOpen = false"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-content-audit"
      label="Content Audit"
      note="Current Block Audits and run history on an owned Track."
      layout="stack"
    >
      <UiContentAudit v-bind="sampleContentAudit" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-invite-codes"
      label="Invite codes"
      note="An author issues codes and can revoke a learner’s access."
      layout="stack"
    >
      <UiInviteCodes v-bind="invites" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-track-leave"
      label="Track leave"
      note="The dialog that asks before a learner leaves a Track. Progress is kept. A private Track cannot be rejoined while it stays private"
    >
      <UiButton icon="arrow-left" @click="leaveOpen = true">Leave the Track</UiButton>
      <UiButton icon="arrow-left" @click="leavePrivateOpen = true">Leave a private Track</UiButton>
      <UiTrackLeave v-model:open="leaveOpen" visibility="public" @leave="leaveOpen = false" />
      <UiTrackLeave
        v-model:open="leavePrivateOpen"
        visibility="private"
        @leave="leavePrivateOpen = false"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-track-filter-heading"
      label="Track filter heading"
      note="The language filter appears once the list holds Tracks in more than one language. A Public Profile keeps it for a single language, so a visitor sees which one"
      layout="stack"
    >
      <UiTrackFilterHeading
        v-model="trackLanguage"
        title="Tracks"
        :count="tracksShown.length"
        :options="trackLanguages"
      />
      <UiTrackStrip
        v-for="t in tracksShown"
        :key="t.id"
        :title="t.title"
        :levels="t.levels"
        :completed="t.complete"
        :note="t.language.toUpperCase() + ' · updated ' + t.updated"
        :to="{ hash: '#board' }"
      />
      <UiTrackFilterHeading
        model-value="*"
        title="Tracks in one language"
        :count="oneLanguageCount"
        :options="oneLanguage"
      />
      <UiTrackFilterHeading
        model-value="*"
        title="Public Tracks"
        :count="oneLanguageCount"
        :options="oneLanguage"
        show-single
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-track-language"
      label="Track language"
      note="A badge where the Track is read, an editor where its owner can correct the tag"
    >
      <UiTrackLanguageBadge language="en" />
      <UiTrackLanguageBadge language="ru" show-name />
      <UiTrackLanguageBadge language="pt-BR" />
      <span class="gap" />
      <UiTrackLanguageEditor :language="savedLanguage" :save="saveLanguage" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-track-sources"
      label="Track sources"
      note="The repository first, then the documents. A long list shows five and offers the rest"
      layout="grid"
    >
      <UiTrackSources :sources="trackSources" />
      <UiTrackSources :sources="sampleSourcesLong" />
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
.gap {
  width: var(--s-4);
}
.state {
  display: grid;
  gap: var(--s-3);
  align-content: start;
  min-width: 0;
}
</style>
