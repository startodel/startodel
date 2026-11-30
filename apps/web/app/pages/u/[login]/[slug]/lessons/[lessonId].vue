<script setup lang="ts">
import { publicBlock } from "@startodel/core";
import {
  lessonPublicSeo,
  publicLanguageLinks,
  trackPublicSeo,
  type PublicLanguageLink,
} from "../../../../../../shared/public-language";
const indexTag = useIndexTag();
definePageMeta({ layout: "site" });
const { locale, t } = useI18n();
const route = useRoute();
const login = encodeURIComponent(String(route.params.login));
const slug = encodeURIComponent(String(route.params.slug));
const id = encodeURIComponent(String(route.params.lessonId));
const path = "/u/" + login + "/" + slug;
const { data, error } = await useFetch(`/api/public/${login}/${slug}/lessons/${id}`, {
  query: { locale: locale.value },
  transform: (lesson) => ({ ...lesson, blocks: lesson.blocks.map(publicBlock) }),
});
const lesson = data.value;
if (!lesson)
  throw createError({
    statusCode: error.value?.statusCode ?? 404,
    message: t("common.error"),
  });
const seo = lessonPublicSeo({
  path: path + "/lessons/" + encodeURIComponent(lesson.id),
  readingLanguage: lesson.readingLanguage,
  primaryLanguage: lesson.language,
  originalLanguage: lesson.originalLanguage,
  translationLanguages: lesson.translationLanguages,
  visibleLanguages: lesson.visibleLanguages,
  shownLanguage: lesson.shownLanguage,
});
const trackSeo = trackPublicSeo({
  path,
  readingLanguage: lesson.readingLanguage,
  primaryLanguage: lesson.language,
  visibleLanguages: lesson.visibleLanguages,
  shownLanguage: lesson.trackShownLanguage,
});
const languages: PublicLanguageLink[] = publicLanguageLinks(
  path + "/lessons/" + encodeURIComponent(lesson.id),
  lesson.visibleLanguages,
  lesson.language,
);
const translation =
  lesson.translation === "missing"
    ? { status: "missing" as const }
    : lesson.translation === "stale"
      ? {
          status: "stale" as const,
          originalTo: path + "/lessons/" + encodeURIComponent(lesson.id),
          locale: lesson.originalLanguage === "ru" ? ("ru" as const) : ("en" as const),
        }
      : undefined;
const lessonPath = path + "/lessons/" + encodeURIComponent(lesson.id);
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
      url: pageUrl(trackSeo.canonicalPath),
    },
  }),
  seo,
);
const trail = lessonTrail(
  indexTag,
  lesson.lessonOrdinal,
  { title: lesson.topicTitle, to: { path, hash: "#topic-" + lesson.topic } },
  { title: lesson.trackTitle, to: path, topicOrdinal: lesson.topicOrdinal },
);
</script>
<template>
  <UiLessonReader
    v-if="data"
    page
    :lesson-id="data.id"
    :title="data.title"
    :crumbs="trail.crumbs"
    :tag="trail.tag"
    :topic-tag="trail.topicTag"
    :topic-title="data.topicTitle"
    :blocks="data.blocks"
    :languages="languages"
    :reading-language="data.readingLanguage"
    :translation="translation"
  >
    <template #meta>
      <NuxtLinkLocale v-if="data.profileEnabled" class="s-link" :to="'/u/' + login">{{
        "@" + route.params.login
      }}</NuxtLinkLocale>
      <span v-else>@{{ route.params.login }}</span>
    </template>
    <template v-if="data.blocks.length" #end
      ><div>
        <UiButton :to="path" icon="arrow-left">{{ data.trackTitle }}</UiButton>
      </div></template
    >
  </UiLessonReader>
  <UiSkeletonList v-else />
</template>
