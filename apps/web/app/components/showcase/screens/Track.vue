<script setup lang="ts">
import { isTopicComplete, type TrackVisibility, type TrackLanguage } from "@startodel/core";
import {
  sampleBoardTopics,
  sampleProgramme,
  sampleEdges,
  sampleTopicDetails,
  sampleTrack,
  sampleTrackPages,
  screenPath,
} from "../sample";
import { sampleContentAudit, useSampleInviteCodes } from "../sample-specimens";
import { useSampleAnalytics } from "../sample-analytics";
const { overview } = useSampleAnalytics();
const invites = useSampleInviteCodes();
const props = defineProps<{ state?: string }>();
const indexTag = useIndexTag();
const sample = sampleBoardTopics(indexTag);
const topics = computed(() => {
  if (props.state === "finished") return sample.filter(isTopicComplete);
  if (props.state === "awaiting") return sample.filter((topic) => topic.id === "t11");
  return sample;
});
const edges = computed(() => {
  const members = new Set(topics.value.map((t) => t.id));
  return sampleEdges.filter((e) => members.has(e.from) && members.has(e.to));
});
const selected = useTrackTopicSelection(topics, "t04");
const details = computed(() => sampleTopicDetails(selected.value));
const language = ref<TrackLanguage>("en");
const visibility = ref<TrackVisibility>("private");
const target = ref<TrackVisibility>("public");
const multilingual = computed(() => props.state === "languages");
const track = computed(() => ({
  title: multilingual.value ? "Устройство Node.js" : sampleTrack.title,
  description: multilingual.value ? "Как устроен цикл событий." : sampleTrack.goal,
  slug: "node",
  language: language.value,
  availableLanguages: multilingual.value ? ["en", "ru"] : ["en"],
  visibility: visibility.value,
  sources: sampleTrack.sources,
}));
const readingLanguage = ref("ru");
const publicUrl = usePublicOrigin().value + useLocalePath()(screenPath("public-track"));
const open = ref(props.state === "publish");
const agree = ref(false);
const saving = ref(false);
function save() {
  saving.value = true;
  setTimeout(() => {
    saving.value = false;
    visibility.value = target.value;
    open.value = false;
  }, 600);
}
const lessonTo = () => screenPath("lesson");
</script>
<template>
  <ShowcaseApp
    :current-track="state === 'topic' ? undefined : 'node'"
    :crumbs="
      state === 'topic'
        ? []
        : [
            { label: $t('nav.dashboard'), to: screenPath('dashboard') },
            { label: sampleTrack.title },
          ]
    "
  >
    <UiTopicOverview
      v-if="state === 'topic'"
      :details="sampleTopicDetails('t04')"
      :lesson-to="lessonTo"
      :topic-to="() => ({ path: screenPath('track'), query: { state: 'topic' } })"
      :translation="{ status: 'missing' }"
    />
    <UiTrackNavigation
      v-else-if="state === 'audit' || state === 'codes'"
      :page="state"
      :links="sampleTrackPages"
      :track-title="track.title"
    >
      <UiContentAudit v-if="state === 'audit'" v-bind="sampleContentAudit" />
      <UiInviteCodes v-else v-bind="invites" />
    </UiTrackNavigation>
    <UiTrackOverview
      v-else
      v-model:selected="selected"
      :track="track"
      :practice="state === 'awaiting' ? undefined : { completed: 1, total: 2, status: 'partial' }"
      :links="sampleTrackPages"
      :topics="topics"
      :programme="sampleProgramme"
      :edges="edges"
      :details="details"
      :next-action="
        state === 'finished'
          ? { kind: 'finished' }
          : state === 'awaiting'
            ? { kind: 'awaiting_author' }
            : { kind: 'lesson', lessonId: 'next', started: true }
      "
      :public-link="{ to: screenPath('public-track'), url: publicUrl }"
      :save-language="
        (tag) => {
          language = tag;
        }
      "
      :reading="
        multilingual
          ? {
              language: readingLanguage,
              languages: ['en', 'ru'],
              save: (tag) => {
                readingLanguage = tag;
              },
            }
          : undefined
      "
      :lang="multilingual ? 'ru' : undefined"
      :translation="
        multilingual
          ? {
              status: 'stale',
              originalTo: {
                path: screenPath('track'),
                query: { state: 'languages', language: 'en' },
              },
            }
          : undefined
      "
      :lesson-to="lessonTo"
      :topic-to="(id) => ({ path: screenPath('track'), query: { topic: id } })"
      @visibility="((agree = false), (open = true))"
    >
      <UiTrackVisibility
        v-model:open="open"
        v-model:agree="agree"
        :current="visibility"
        v-model:target="target"
        :saving="saving"
        @save="save"
      />
      <template #summary>
        <UiTrackAuthorSummary
          :links="sampleTrackPages"
          :audit="sampleContentAudit"
          :learners="overview.counts"
          :codes="invites.codes"
        />
      </template>
    </UiTrackOverview>
  </ShowcaseApp>
</template>
