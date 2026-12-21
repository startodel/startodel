<script setup lang="ts">
import { lessonPeek } from "../../../../shared/lesson-peek";
import type { PublicBlock } from "@startodel/core";
import {
  sampleEdges,
  sampleLesson,
  samplePublicTrack,
  sampleSyllabus,
  screenPath,
} from "../sample";
import { publicTrackTopics } from "../../../utils/public-track";
const languages = [
  { code: "en", to: screenPath("public-track"), locale: "en" as const },
  { code: "ru", to: screenPath("public-track"), locale: "ru" as const },
];
const indexTag = useIndexTag();
const props = defineProps<{ state?: string }>();
const track = samplePublicTrack;
const viewer = computed(() =>
  props.state === "owner"
    ? "owner"
    : ["learner", "started"].includes(props.state ?? "")
      ? "learner"
      : "guest",
);
const topics = publicTrackTopics(indexTag, sampleSyllabus, sampleEdges, () => ({
  to: screenPath("lesson") + "?state=public",
}));
const description = splitTrackDescription(track.description);
const peek = {
  id: topics[0]!.lessons[0]!.id,
  title: topics[0]!.lessons[0]!.title,
  minutes: topics[0]!.lessons[0]!.minutes,
  to: screenPath("lesson") + "?state=public",
  blocks: lessonPeek(sampleLesson.blocks as PublicBlock[]),
};
const localePath = useLocalePath();
const publicUrl = usePublicOrigin().value + localePath(screenPath("public-track"));
const starting = ref(false);
function start() {
  starting.value = true;
  setTimeout(() => {
    starting.value = false;
    navigateTo(localePath(screenPath("lesson")));
  }, 700);
}
</script>
<template>
  <ShowcaseSite :signed-in="viewer !== 'guest'">
    <UiPublicTrack
      visibility="public"
      :title="track.title"
      :slug="track.slug"
      :audience="track.audience"
      :description="description"
      :author="{ ...track.owner, avatarUrl: null }"
      :profile-to="screenPath('public-profile')"
      :public-url="publicUrl"
      :topics="topics"
      :edges="sampleEdges"
      :sources="track.sources"
      :peek="peek"
      :progress="
        state === 'started' || state === 'owner'
          ? [
              { slug: 't01', level: 3, readCount: 3, lessonCount: 3 },
              { slug: 't02', level: 1, readCount: 1, lessonCount: 4 },
            ]
          : undefined
      "
      :viewer="viewer"
      :starting="starting"
      :started="state === 'started' ? screenPath('lesson') : undefined"
      content-language="en"
      :workspace-to="screenPath('track')"
      :visibility-to="{ path: screenPath('track'), query: { state: 'publish' } }"
      :sign-in-to="screenPath('signin')"
      :languages="languages"
      reading-language="en"
      :translation="
        state === 'stale'
          ? { status: 'stale', originalTo: screenPath('public-track'), locale: 'en' }
          : undefined
      "
      @start="start"
    />
  </ShowcaseSite>
</template>
