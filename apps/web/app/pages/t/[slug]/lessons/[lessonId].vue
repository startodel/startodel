<script setup lang="ts">
import { pageLocale } from "../../../../../shared/locale";
import { publicBlock } from "@startodel/core";
import {
  publicLessonLanguages,
  publicTrackPath,
  trackPublicSeo,
} from "../../../../../shared/public-language";
definePageMeta({ layout: "site" });
const { t } = useI18n();
const route = useRoute();
const localePath = useLocalePath();
const urlLanguage = pageLocale(route.path);
const slug = encodeURIComponent(String(route.params.slug));
const id = encodeURIComponent(String(route.params.lessonId));
const path = publicTrackPath(String(route.params.slug));
const { data, error } = await useFetch(`/api/public/catalog/tracks/${slug}/lessons/${id}`, {
  query: { locale: urlLanguage },
  transform: (lesson) => ({ ...lesson, blocks: lesson.blocks.map(publicBlock) }),
});
const lesson = data.value;
if (!lesson)
  throw createError({
    statusCode: error.value?.statusCode ?? 404,
    message: t("common.error"),
  });

// A public Lesson can carry an unlisted version ID. Recheck access on each request.
if (import.meta.server && lesson.blocks.some((block) => block.type === "board"))
  useResponseHeader("cache-control").value = "private, no-store";
if (lesson.visibility === "invite") useSeoMeta({ robots: "noindex" });
const lessonPath = path + "/lessons/" + encodeURIComponent(lesson.id);
const seo = trackPublicSeo(
  lessonPath,
  publicLessonLanguages(lesson, lesson.visibleLanguages),
  urlLanguage,
);
if (!seo) throw createError({ statusCode: 404, message: t("common.error") });
const { loggedIn } = useUserSession();
const signedIn = import.meta.server ? useRequestEvent()!.context.publicSignedIn : loggedIn.value;
if (seo.shownLanguage !== urlLanguage) {
  await navigateTo(seo.canonicalPath + route.fullPath.slice(route.path.length), {
    redirectCode: 302,
    replace: true,
  });
} else if (signedIn) {
  const request = useRequestFetch();
  const { data: viewer, error: viewerError } = await useAsyncData(
    "lesson-viewer:" + slug + ":" + lesson.id,
    () => request(`/api/tracks/${slug}/lessons/${lesson.id}/viewer`),
  );
  if (viewerError.value) throw viewerError.value;
  if (viewer.value?.lessonId) {
    await navigateTo(
      localePath({
        path: "/lessons/" + viewer.value.lessonId,
        query: { track: viewer.value.trackSlug },
      }),
      { redirectCode: 302, replace: true },
    );
  }
}
const trackSeo = trackPublicSeo(path, lesson.visibleLanguages, urlLanguage);
const original = seo.languages.find((link) => link.code === lesson.originalLanguage);
const translation =
  lesson.translation === "missing"
    ? { status: "missing" as const }
    : lesson.translation === "stale"
      ? {
          status: "stale" as const,
          originalTo: original?.to,
          locale: original?.locale,
        }
      : undefined;
usePublicHead(
  t("public.lessonTitle", { title: lesson.title }),
  lesson.summary || t("public.lesson", { title: lesson.trackTitle }),
  lessonPath,
  "article",
  (pageUrl) => ({
    "@type": "LearningResource",
    name: lesson.title,
    inLanguage: lesson.shownLanguage,
    isPartOf: {
      "@type": "Course",
      name: lesson.trackTitle,
      inLanguage: lesson.trackShownLanguage,
      url: trackSeo && pageUrl(trackSeo.canonicalPath),
    },
  }),
  seo,
);
const publicUrl = usePublicOrigin().value + seo.canonicalPath;
const trackPath = trackSeo?.canonicalPath ?? path;
const crumbs = lessonCrumbs(
  { label: lesson.topicTitle, to: { path: trackPath, hash: "#topic-" + lesson.topic } },
  { label: lesson.trackTitle, to: trackPath },
);
const runner = useLessonRunner(lesson.id, () => lesson.runnerAvailable, slug);
const feedback = useLessonFeedback("public", () => String(route.params.slug), lesson.id);
</script>
<template>
  <UiLessonReader
    v-if="data"
    page
    :feedback="feedback"
    :lesson-id="data.id"
    :title="data.title"
    :minutes="data.effort.minutes"
    :crumbs="crumbs"
    :public-url="publicUrl"
    :runner="runner"
    :load-board="loadLessonBoard"
    :blocks="data.blocks"
    :terms="data.terms"
    :languages="seo.languages"
    :reading-language="data.readingLanguage"
    :translation="translation"
  >
    <template #meta>
      <NuxtLinkLocale v-if="data.profileEnabled" :to="'/u/' + data.login">{{
        "@" + data.login
      }}</NuxtLinkLocale>
      <span v-else>@{{ data.login }}</span>
    </template>
    <template #end>
      <UiPublicLessonEnd
        :track-title="data.trackTitle"
        :track-to="path"
        :start-to="{ path, query: { start: '1' } }"
        :locale="trackSeo?.shownLanguage"
        :share-url="publicUrl"
        :share-title="data.title"
        :share-text="$t('public.lessonShareText', { track: data.trackTitle })"
      />
    </template>
  </UiLessonReader>
  <UiSkeletonList v-else />
</template>
