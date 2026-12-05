<script setup lang="ts">
import { publicBlock, shownLanguage } from "@startodel/core";
import { pageLocale, privateTrackPath } from "../../../../shared/locale";
import {
  publicLessonLanguages,
  publicReadingLocale,
  publicContentLink,
  publicTrackPath,
  trackPublicSeo,
} from "../../../../shared/public-language";
import { publicTrackTopics } from "../../../utils/public-track";
const indexTag = useIndexTag();
definePageMeta({ layout: "site" });
const localePath = useLocalePath();
const { t } = useI18n();
const displayDate = useDisplayDate();
const route = useRoute();
const urlLanguage = pageLocale(route.path);
const slug = String(route.params.slug);
const path = publicTrackPath(slug);
const { data, error } = await useFetch(`/api/public/catalog/tracks/${encodeURIComponent(slug)}`, {
  query: { locale: urlLanguage },
});
const track = data.value;
if (!track)
  throw createError({
    statusCode: error.value?.statusCode ?? 404,
    message: t("common.error"),
  });

const login = track.author.login;
const seo = trackPublicSeo(path, track.visibleLanguages, urlLanguage);
if (!seo) throw createError({ statusCode: 404, message: t("common.error") });
if (seo.shownLanguage !== urlLanguage)
  await navigateTo(seo.canonicalPath + route.fullPath.slice(route.path.length), {
    redirectCode: 302,
    replace: true,
  });
const profilePath = "/u/" + encodeURIComponent(track.author.login);
const description = splitTrackDescription(track.description);
const lessons = new Map(
  track.topics.flatMap((topic) => topic.lessons.map((lesson) => [lesson.id, lesson])),
);
const topics = publicTrackTopics(indexTag, track.topics, track.edges, (id) => {
  const language = publicReadingLocale(
    publicLessonLanguages(lessons.get(id)!, track.visibleLanguages),
    urlLanguage,
  );
  if (language) return publicContentLink(path + "/lessons/" + encodeURIComponent(id), language);
});
// The story shows how a Lesson works on the opening of the first one. Only the excerpt is kept.
const firstLesson = topics[0]?.lessons[0];
const { data: peek } = await useAsyncData("track-peek:" + slug + ":" + urlLanguage, async () => {
  if (!firstLesson) return null;
  try {
    const lesson = await $fetch(
      `/api/public/catalog/tracks/${encodeURIComponent(slug)}/lessons/${encodeURIComponent(firstLesson.id)}`,
      { query: { locale: urlLanguage } },
    );
    return {
      id: lesson.id,
      title: lesson.title,
      lang: lesson.shownLanguage,
      blocks: lessonPeek(lesson.blocks.map(publicBlock)),
    };
  } catch {
    return null;
  }
});
const topicStatus = track.topics.map((topic) => topic.translation);
const original = seo.languages.find((link) => link.code === track.language);
const translation =
  topicStatus.includes("missing") || track.translation === "missing"
    ? { status: "missing" as const }
    : topicStatus.includes("stale") || track.translation === "stale"
      ? {
          status: "stale" as const,
          originalTo: original?.to,
          locale: original?.locale,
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
        return {
          "@type": "LearningResource",
          name: lesson.title,
          inLanguage: shown,
          url: lesson.to && pageUrl(lesson.to),
        };
      }),
    })),
  }),
  seo,
);
const { loggedIn } = useUserSession();
const signedIn = import.meta.server ? useRequestEvent()!.context.publicSignedIn : loggedIn.value;
const request = useRequestFetch();
const { data: viewer, error: viewerError } = await useAsyncData("track-viewer:" + slug, () =>
  signedIn ? request(`/api/tracks/${encodeURIComponent(slug)}/viewer`) : Promise.resolve(null),
);
if (viewerError.value) throw viewerError.value;
const publicUrl = usePublicOrigin().value + seo.canonicalPath;
const returnTo = seo.canonicalPath + "?start=1";
const signInTo = { path: "/signin", query: { returnTo } };
const onboardingTo = { path: "/onboarding", query: { returnTo } };
const busy = ref(false);
const forkFailed = ref(false);
function forkPath(copy: { slug: string; lessonId?: string }) {
  return copy.lessonId
    ? { path: "/lessons/" + copy.lessonId, query: { track: copy.slug } }
    : privateTrackPath(copy.slug);
}
const existingTo = computed(() =>
  viewer.value?.fork
    ? viewer.value.onboarded
      ? forkPath(viewer.value.fork)
      : onboardingTo
    : undefined,
);
function beforeFork() {
  if (!viewer.value) return signInTo;
  if (viewer.value.role === "owner") return privateTrackPath(slug);
  if (!viewer.value.onboarded) return onboardingTo;
  return existingTo.value;
}
async function fork() {
  if (busy.value || (track?.isFork && !existingTo.value)) return;
  const target = beforeFork();
  if (target) return navigateTo(localePath(target), { replace: true });
  busy.value = true;
  forkFailed.value = false;
  try {
    const copy = await $fetch("/api/tracks/fork", { method: "POST", body: { login, slug } });
    await refreshDashboard();
    await navigateTo(localePath(forkPath(copy)), { replace: true });
  } catch {
    forkFailed.value = true;
  } finally {
    busy.value = false;
  }
}
if (import.meta.server && (!track.isFork || existingTo.value) && route.fullPath === returnTo) {
  const target = beforeFork();
  if (target) await navigateTo(localePath(target), { replace: true });
}
onMounted(() => {
  watch(
    () => route.fullPath,
    (current) => {
      if (current === returnTo) void fork();
    },
    { immediate: true },
  );
});
const source = track.forkedFrom?.source;
const forkedFrom = track.forkedFrom && {
  login: track.forkedFrom.login,
  slug: track.forkedFrom.slug,
  to: source ? publicTrackPath(source.slug) : undefined,
};
const forks = track.forks.map((f) => ({
  login: f.login,
  slug: f.slug,
  title: f.title,
  language: f.language,
  visibleLanguages: f.visibleLanguages,
  updated: displayDate(f.createdAt),
  to: publicTrackPath(f.slug),
  profileTo: f.profileEnabled ? "/u/" + encodeURIComponent(f.login) : undefined,
}));
</script>
<template>
  <UiPublicTrack
    :is-fork="track.isFork"
    :title="track.title"
    :slug="slug"
    :description="description"
    :author="track.author"
    :profile-to="track.author.profileEnabled ? profilePath : undefined"
    :public-url="publicUrl"
    :topics="topics"
    :edges="track.edges"
    :sources="track.sources"
    :peek="
      peek && {
        ...peek,
        minutes: firstLesson?.minutes,
        to: firstLesson?.to,
        locale: firstLesson?.locale,
      }
    "
    :forked-from="forkedFrom"
    :progress="viewer?.progress"
    :viewer="viewer?.role ?? 'guest'"
    :forked="existingTo"
    :sign-in-to="signInTo"
    :content-language="track.shownLanguage"
    :forking="busy"
    :fork-failed="forkFailed"
    :forks="forks"
    :languages="seo.languages"
    :reading-language="track.readingLanguage"
    :translation="translation"
    :workspace-to="privateTrackPath(slug)"
    :visibility-to="{ path: privateTrackPath(slug), query: { visibility: 'edit' } }"
    @fork="fork"
  />
</template>
