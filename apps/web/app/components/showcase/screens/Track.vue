<script setup lang="ts">
import type { TrackLanguage } from "@startodel/core";
import {
  sampleBoardTopics,
  sampleEdges,
  sampleTopicDetails,
  sampleTrack,
  screenPath,
} from "../sample";
const props = defineProps<{ state?: string }>();
const indexTag = useIndexTag();
const route = useRoute();
const topics = sampleBoardTopics(indexTag).map(({ id, tag, title, level, lessons, read }) => ({
  id,
  tag,
  title,
  level,
  hasUnreadLessons: read < lessons,
}));
const selected = ref<string>();
watch(
  () => topics.find((topic) => topic.id === route.query.topic)?.id ?? "t04",
  (id) => {
    selected.value = id;
  },
  { immediate: true },
);
const details = computed(() => sampleTopicDetails(selected.value));
const language = ref<TrackLanguage>("en");
const published = ref(false);
const track = computed(() => ({
  title: sampleTrack.title,
  description: sampleTrack.goal,
  slug: "node-runtime-internals",
  language: language.value,
  public: published.value,
  forkCount: 3,
  forkedFrom: { login: "mkarpov", slug: "node-internals", to: screenPath("public-track") },
  sources: sampleTrack.sources,
}));
const publicUrl = usePublicOrigin().value + useLocalePath()(screenPath("public-track"));
const open = ref(props.state === "publish");
const agree = ref(false);
const saving = ref(false);
function save() {
  saving.value = true;
  setTimeout(() => {
    saving.value = false;
    published.value = !published.value;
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
    />
    <UiTrackOverview
      v-else
      v-model:selected="selected"
      :track="track"
      :topics="topics"
      :edges="sampleEdges"
      :details="details"
      :next="{ to: screenPath('lesson'), started: true }"
      :public-link="{ to: screenPath('public-track'), url: publicUrl }"
      :save-language="
        (tag) => {
          language = tag;
        }
      "
      :lesson-to="lessonTo"
      :topic-to="(id) => ({ path: screenPath('track'), query: { topic: id } })"
      @visibility="((agree = false), (open = true))"
    >
      <UiTrackVisibility
        v-model:open="open"
        v-model:agree="agree"
        :published="published"
        :saving="saving"
        @save="save"
      />
    </UiTrackOverview>
  </ShowcaseApp>
</template>
