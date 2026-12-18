<script setup lang="ts">
import type { TrackExerciseSummary } from "../../../ui-types/exercise";
import { isTopicComplete, type TrackVisibility, type TrackLanguage } from "@startodel/core";
import {
  sampleExerciseV2,
  useSampleExercisePractice,
  sampleBoardTopics,
  sampleProgramme,
  sampleEdges,
  sampleTopicDetails,
  sampleTrack,
  sampleTrackPages,
  screenPath,
} from "../sample";
import { sampleTrackProgress, sampleContentAudit, useSampleInviteCodes } from "../sample-specimens";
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
const example = useSampleExercisePractice();
const lessonTo = () => screenPath("lesson");
const practiceTo = { path: screenPath("track"), query: { state: "exercises" } };
const exercises: TrackExerciseSummary[] = [
  {
    id: "lag",
    title: sampleExerciseV2.statement.goal,
    locked: false,
    remaining: [],
    outcome: "not-started",
  },
  {
    id: "prior",
    title: "Clear the interval",
    locked: true,
    remaining: [sampleProgramme.find((lesson) => !lesson.read)!],
    outcome: "solved",
  },
  {
    id: "timers",
    title: "Compare two timers",
    locked: true,
    remaining: [sampleProgramme.find((lesson) => !lesson.read)!],
    outcome: "not-started",
  },
];
</script>
<template>
  <ShowcaseApp :current-track="state === 'topic' ? undefined : 'node'">
    <UiTopicOverview
      v-if="state === 'topic'"
      :details="sampleTopicDetails('t04')"
      :lesson-to="lessonTo"
      :topic-to="() => ({ path: screenPath('track'), query: { state: 'topic' } })"
      :translation="{ status: 'missing' }"
    />
    <UiTrackExercise
      v-else-if="state === 'exercise'"
      :body="sampleExerciseV2"
      :track="track"
      v-bind="example.practice"
      :actions="example.actions"
      :related-lessons="[sampleProgramme[0]!]"
      :outcome="
        example.practice.steps[0]!.solved
          ? 'solved'
          : example.revealed.value
            ? 'solved-with-help'
            : 'not-started'
      "
      :back-to="practiceTo"
      :lesson-to="lessonTo"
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
    <UiTrackWorkspace
      v-else
      :practice="state === 'exercises'"
      :programme-to="screenPath('track')"
      :practice-to="practiceTo"
      :exercise-count="exercises.length"
      :track="track"
      :links="sampleTrackPages"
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
      <UiTrackPractice
        v-if="state === 'exercises'"
        :track="track.slug"
        :exercises="exercises"
        :lesson-to="lessonTo"
        :exercise-to="() => ({ path: screenPath('track'), query: { state: 'exercise' } })"
      />
      <UiTrackOverview
        v-else
        :practice-to="practiceTo"
        :exercises="exercises"
        v-model:selected="selected"
        :track="track"
        :topics="topics"
        :programme="sampleProgramme"
        :edges="edges"
        :details="details"
        :next-action="
          state === 'finished'
            ? { kind: 'finished' }
            : state === 'awaiting'
              ? { kind: 'awaiting_author' }
              : {
                  kind: 'lesson',
                  lessonId: sampleProgramme.find((l) => !l.read)!.id,
                  started: true,
                }
        "
        :lesson-to="lessonTo"
        :topic-to="(id) => ({ path: screenPath('track'), query: { topic: id } })"
      >
        <template #progress>
          <UiTrackProgress :data="sampleTrackProgress" :example-to="screenPath('lesson')" />
        </template>
        <template #summary>
          <UiTrackAuthorSummary
            :links="sampleTrackPages"
            :audit="sampleContentAudit"
            :learners="overview.counts"
            :codes="invites.codes"
          />
        </template>
      </UiTrackOverview>
    </UiTrackWorkspace>
  </ShowcaseApp>
</template>
