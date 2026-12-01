<script setup lang="ts">
import { shownLanguage } from "@startodel/core";
import { basePath, publicUrlLanguage, privateTrackPath } from "../../../../../shared/locale";
import {
  englishContentRedirect,
  lessonPublicSeo,
  publicLanguageLinks,
  trackPublicSeo,
  type PublicLanguageLink,
} from "../../../../../shared/public-language";
import { publicTrackTopics } from "../../../../utils/public-track";
const indexTag = useIndexTag();
definePageMeta({ layout: "site" });
const localePath = useLocalePath();
const { t } = useI18n();
const displayDate = useDisplayDate();
const route = useRoute();
const urlLanguage = publicUrlLanguage(route.path);
const login = String(route.params.login);
const slug = String(route.params.slug);
const path = "/u/" + encodeURIComponent(login) + "/" + encodeURIComponent(slug);
const { data, error } = await useFetch(
  `/api/public/${encodeURIComponent(login)}/${encodeURIComponent(slug)}`,
  { query: { locale: urlLanguage } },
);
const track = data.value;
if (!track)
  throw createError({
    statusCode: error.value?.statusCode ?? 404,
    message: t("common.error"),
  });
const redirectCode =
  urlLanguage === "en" && englishContentRedirect(track.language, track.availableLanguages);
if (redirectCode) {
  await navigateTo(basePath(route.fullPath), { redirectCode, replace: true });
}

const profilePath = "/u/" + encodeURIComponent(track.author.login);
const description = splitTrackDescription(track.description);
const topics = publicTrackTopics(
  indexTag,
  track.topics,
  track.edges,
  (id) => route.path.replace(/\/$/, "") + "/lessons/" + encodeURIComponent(id),
);
const lessons = new Map(
  track.topics.flatMap((topic) => topic.lessons.map((lesson) => [lesson.id, lesson])),
);
const seo = trackPublicSeo({
  path,
  readingLanguage: track.readingLanguage,
  primaryLanguage: track.language,
  visibleLanguages: track.visibleLanguages,
  shownLanguage: track.shownLanguage,
});
const languages: PublicLanguageLink[] = publicLanguageLinks(
  path,
  track.visibleLanguages,
  track.language,
);
const topicStatus = track.topics.map((topic) => topic.translation);
const translation =
  topicStatus.includes("missing") || track.translation === "missing"
    ? { status: "missing" as const }
    : topicStatus.includes("stale") || track.translation === "stale"
      ? {
          status: "stale" as const,
          originalTo: path,
          locale: "en" as const,
        }
      : undefined;
usePublicHead(
  t("public.trackTitle", { title: track.title }),
  description.lead || t("public.by", { author: "@" + login }),
  path,
  "website",
  (pageUrl) => ({
    "@type": "Course",
    name: track.title,
    description: description.lead || undefined,
    inLanguage: track.shownLanguage,
    author: {
      "@type": "Person",
      name: track.author.name || track.author.login,
      url: track.author.profileEnabled ? pageUrl(profilePath) : undefined,
    },
    syllabusSections: topics.map((topic) => ({
      "@type": "Syllabus",
      name: topic.title,
      description: topic.summary || undefined,
      hasPart: topic.lessons.map((lesson) => {
        const source = lessons.get(lesson.id);
        const shown = source
          ? shownLanguage(source.originalLanguage, track.readingLanguage, source.translation)
          : track.shownLanguage;
        const canonical = source
          ? lessonPublicSeo({
              path: path + "/lessons/" + encodeURIComponent(lesson.id),
              readingLanguage: track.readingLanguage,
              primaryLanguage: track.language,
              originalLanguage: source.originalLanguage,
              translationLanguages: source.translationLanguages,
              availableLanguages: track.availableLanguages,
              visibleLanguages: track.visibleLanguages,
              shownLanguage: shown,
            }).canonicalPath
          : lesson.to;
        return {
          "@type": "LearningResource",
          name: lesson.title,
          inLanguage: shown,
          url: pageUrl(canonical),
        };
      }),
    })),
  }),
  seo,
);
const { user } = useUserSession();
const { data: viewer } = await useAsyncData(
  "viewer-handle",
  async () => (user.value ? await $fetch("/api/profile/handle") : null),
  { server: false, watch: [user] },
);
const isOwner = computed(() => viewer.value?.handle === login);
const publicUrl = usePublicOrigin().value + seo.canonicalPath;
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
  visibleLanguages: f.visibleLanguages,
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
    :languages="languages"
    :reading-language="track.readingLanguage"
    :translation="translation"
    :workspace-to="privateTrackPath(slug)"
    :visibility-to="{ path: privateTrackPath(slug), query: { visibility: 'edit' } }"
    :forks-to="{ path: route.path, hash: '#forks' }"
    @fork="fork"
  />
</template>
