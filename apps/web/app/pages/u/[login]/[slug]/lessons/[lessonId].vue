<script setup lang="ts">
import { publicBlock } from "@startodel/core";
const indexTag = useIndexTag();
definePageMeta({ layout: "site" });
const { t } = useI18n();
const route = useRoute();
const login = encodeURIComponent(String(route.params.login));
const slug = encodeURIComponent(String(route.params.slug));
const id = encodeURIComponent(String(route.params.lessonId));
const path = "/u/" + login + "/" + slug;
const { data, error } = await useFetch(`/api/public/${login}/${slug}/lessons/${id}`, {
  transform: (lesson) => ({ ...lesson, blocks: lesson.blocks.map(publicBlock) }),
});
const lesson = data.value;
if (!lesson)
  throw createError({
    statusCode: error.value?.statusCode ?? 404,
    message: t("common.error"),
  });
usePublicHead(
  t("public.lessonTitle", { title: lesson.title }),
  lesson.summary || t("public.lesson", { title: lesson.trackTitle }),
  path + "/lessons/" + encodeURIComponent(lesson.id),
  "article",
  (pageUrl) => ({
    "@type": "LearningResource",
    name: lesson.title,
    isPartOf: {
      "@type": "Course",
      name: lesson.trackTitle,
      inLanguage: lesson.language,
      url: pageUrl(path),
    },
  }),
  lesson.language,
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
