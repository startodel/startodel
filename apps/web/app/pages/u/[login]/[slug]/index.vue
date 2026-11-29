<script setup lang="ts">
import { privateTrackPath } from "../../../../../shared/locale";
import { publicTrackTopics } from "../../../../utils/public-track";
const indexTag = useIndexTag();
definePageMeta({ layout: "site" });
const localePath = useLocalePath();
const { t } = useI18n();
const displayDate = useDisplayDate();
const route = useRoute();
const login = String(route.params.login);
const slug = String(route.params.slug);
const path = "/u/" + encodeURIComponent(login) + "/" + encodeURIComponent(slug);
const { data, error } = await useFetch(
  `/api/public/${encodeURIComponent(login)}/${encodeURIComponent(slug)}`,
);
const track = data.value;
if (!track)
  throw createError({
    statusCode: error.value?.statusCode ?? 404,
    message: t("common.error"),
  });
const profilePath = "/u/" + encodeURIComponent(track.author.login);
const description = splitTrackDescription(track.description);
const topics = publicTrackTopics(
  indexTag,
  track.topics,
  track.edges,
  (id) => path + "/lessons/" + encodeURIComponent(id),
);
usePublicHead(
  t("public.trackTitle", { title: track.title }),
  description.lead || t("public.by", { author: "@" + login }),
  path,
  "website",
  (pageUrl) => ({
    "@type": "Course",
    name: track.title,
    description: description.lead || undefined,
    author: {
      "@type": "Person",
      name: track.author.name || track.author.login,
      url: track.author.profileEnabled ? pageUrl(profilePath) : undefined,
    },
    syllabusSections: topics.map((topic) => ({
      "@type": "Syllabus",
      name: topic.title,
      description: topic.summary || undefined,
      hasPart: topic.lessons.map((lesson) => ({
        "@type": "LearningResource",
        name: lesson.title,
        inLanguage: track.language,
        url: pageUrl(lesson.to),
      })),
    })),
  }),
  track.language,
);
const { user } = useUserSession();
const { data: viewer } = await useAsyncData(
  "viewer-handle",
  async () => (user.value ? await $fetch("/api/profile/handle") : null),
  { server: false, watch: [user] },
);
const isOwner = computed(() => viewer.value?.handle === login);
const publicUrl = usePublicOrigin().value + localePath(path);
const busy = ref(false);
const forkFailed = ref(false);
async function fork() {
  if (busy.value) return;
  busy.value = true;
  forkFailed.value = false;
  try {
    const track = await $fetch("/api/tracks/fork", { method: "POST", body: { login, slug } });
    await refreshDashboard();
    await navigateTo(localePath(privateTrackPath(track.slug)));
  } catch {
    forkFailed.value = true;
  } finally {
    busy.value = false;
  }
}
const source = track.forkedFrom?.source;
const forkedFrom = track.forkedFrom && {
  login: track.forkedFrom.login,
  slug: track.forkedFrom.slug,
  to: source
    ? "/u/" + encodeURIComponent(source.login) + "/" + encodeURIComponent(source.slug)
    : undefined,
};
const forks = track.forks.map((f) => ({
  login: f.login,
  slug: f.slug,
  title: f.title,
  language: f.language,
  updated: displayDate(f.createdAt),
  to: "/u/" + encodeURIComponent(f.login) + "/" + encodeURIComponent(f.slug),
  profileTo: f.profileEnabled ? "/u/" + encodeURIComponent(f.login) : undefined,
}));
</script>
<template>
  <UiPublicTrack
    :title="track.title"
    :slug="slug"
    :description="description"
    :author="track.author"
    :profile-to="track.author.profileEnabled ? profilePath : undefined"
    :public-url="publicUrl"
    :topics="topics"
    :edges="track.edges"
    :sources="track.sources"
    :fork-count="track.forkCount"
    :dates="
      $t('public.created', {
        created: displayDate(track.createdAt),
        updated: displayDate(track.updatedAt),
      })
    "
    :forked-from="forkedFrom"
    :viewer="isOwner ? 'owner' : user ? 'learner' : 'guest'"
    :forking="busy"
    :fork-failed="forkFailed"
    :forks="forks"
    :workspace-to="privateTrackPath(slug)"
    :visibility-to="{ path: privateTrackPath(slug), query: { visibility: 'edit' } }"
    :forks-to="{ path, hash: '#forks' }"
    @fork="fork"
  />
</template>
