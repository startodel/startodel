<script setup lang="ts">
import { pageLocale } from "../../../../../shared/locale";
import { publicBlock } from "@startodel/core";
import {
  publicLessonLanguages,
  publicTrackPath,
  trackPublicSeo,
} from "../../../../../shared/public-language";
const indexTag = useIndexTag();
definePageMeta({ layout: "site" });
const { t } = useI18n();
const route = useRoute();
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

const lessonPath = path + "/lessons/" + encodeURIComponent(lesson.id);
const seo = trackPublicSeo(
  lessonPath,
  publicLessonLanguages(lesson, lesson.visibleLanguages),
  urlLanguage,
);
if (!seo) throw createError({ statusCode: 404, message: t("common.error") });
if (seo.shownLanguage !== urlLanguage)
  await navigateTo(seo.canonicalPath + route.fullPath.slice(route.path.length), {
    redirectCode: 302,
    replace: true,
  });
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
const trail = lessonTrail(
  indexTag,
  lesson.lessonOrdinal,
  { title: lesson.topicTitle, to: { path: trackPath, hash: "#topic-" + lesson.topic } },
  { title: lesson.trackTitle, to: trackPath, topicOrdinal: lesson.topicOrdinal },
);
const feedback = useLessonFeedback("public", () => String(route.params.slug), lesson.id);
</script>
<template>
  <UiLessonReader
    v-if="data"
    page
    :feedback="feedback"
    :lesson-id="data.id"
    :title="data.title"
    :crumbs="trail.crumbs"
    :tag="trail.tag"
    :topic-tag="trail.topicTag"
    :topic-title="data.topicTitle"
    :blocks="data.blocks"
    :languages="seo.languages"
    :reading-language="data.readingLanguage"
    :translation="translation"
  >
    <template #meta>
      <NuxtLinkLocale v-if="data.profileEnabled" class="s-link" :to="'/u/' + data.login">{{
        "@" + data.login
      }}</NuxtLinkLocale>
      <span v-else>@{{ data.login }}</span>
      <UiAuthorNotice :login="data.login" :public-url="publicUrl" />
    </template>
    <template v-if="data.blocks.length" #end
      ><div>
        <UiButton :to="trackPath" icon="arrow-left">{{ data.trackTitle }}</UiButton>
      </div></template
    >
  </UiLessonReader>
  <UiSkeletonList v-else />
</template>
