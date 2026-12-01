<script setup lang="ts">
import { sampleEdges, sampleForks, samplePublicTrack, sampleSyllabus, screenPath } from "../sample";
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
    : ["learner", "forked"].includes(props.state ?? "")
      ? "learner"
      : "guest",
);
const topics = publicTrackTopics(indexTag, sampleSyllabus, sampleEdges, () => ({
  to: screenPath("lesson") + "?state=public",
}));
const description = splitTrackDescription(track.description);
const displayDate = useDisplayDate();
const localePath = useLocalePath();
const publicUrl = usePublicOrigin().value + localePath(screenPath("public-track"));
const forks = sampleForks.map(({ login, name, slug, title, language, updated }) => ({
  login,
  name,
  slug,
  title,
  language,
  updated,
  to: screenPath("public-track"),
  profileTo: screenPath("public-profile"),
}));
const forking = ref(false);
function fork() {
  forking.value = true;
  setTimeout(() => {
    forking.value = false;
    navigateTo(localePath(screenPath("lesson")));
  }, 700);
}
</script>
<template>
  <ShowcaseSite :signed-in="viewer !== 'guest'">
    <UiPublicTrack
      :title="track.title"
      :slug="track.slug"
      :description="description"
      :author="{ ...track.owner, avatarUrl: null }"
      :profile-to="screenPath('public-profile')"
      :public-url="publicUrl"
      :topics="topics"
      :edges="sampleEdges"
      :sources="track.sources"
      :dates="
        $t('public.created', {
          created: displayDate(track.createdAt),
          updated: displayDate(track.updatedAt),
        })
      "
      :fork-count="track.forkCount"
      :forked-from="{ ...track.forkedFrom, to: screenPath('public-track') }"
      :viewer="viewer"
      :forking="forking"
      :forked="state === 'forked' ? screenPath('lesson') : undefined"
      content-language="en"
      :forks="forks"
      :workspace-to="screenPath('track')"
      :visibility-to="{ path: screenPath('track'), query: { state: 'publish' } }"
      :sign-in-to="screenPath('signin')"
      :forks-to="{ path: screenPath('public-track'), hash: '#forks' }"
      :languages="languages"
      reading-language="en"
      :translation="
        state === 'stale'
          ? { status: 'stale', originalTo: screenPath('public-track'), locale: 'en' }
          : undefined
      "
      @fork="fork"
    />
  </ShowcaseSite>
</template>
