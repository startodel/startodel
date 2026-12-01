<script setup lang="ts">
definePageMeta({ layout: "app" });
const { t } = useI18n();
const route = useRoute();
await rememberReadingLanguageFromQuery(() => refresh());
const trackRef = computed(() =>
  typeof route.query.track === "string" ? route.query.track : undefined,
);
const { data, error, refresh } = await useTopicDetails(
  computed(() => String(route.params.id)),
  trackRef,
);
if (error.value?.statusCode === 404)
  throw createError({ statusCode: 404, message: t("topic.load") });
useHead({ title: () => data.value?.topic.title ?? t("topic.lessons") });
const notice = computed(() => {
  const details = data.value;
  if (!details?.topic.translation) return;
  return translationNotice(
    details.topic.translation,
    originalReadingLink(
      details.topic.translation,
      details.topic.language,
      details.readingLanguage,
      details.track?.availableLanguages,
      {
        path: "/topics/" + details.topic.id,
        query: { track: details.track?.slug, language: details.topic.language },
      },
    ),
  );
});
</script>
<template>
  <UiTopicOverview
    :details="data"
    :load-failed="!!error"
    :translation="notice"
    @retry="refresh()"
  />
</template>
