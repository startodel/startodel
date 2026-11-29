<script setup lang="ts">
definePageMeta({ layout: "app" });
const { t } = useI18n();
const route = useRoute();
const { data, error, refresh } = await useTopicDetails(computed(() => String(route.params.id)));
if (error.value?.statusCode === 404)
  throw createError({ statusCode: 404, message: t("topic.load") });
useHead({ title: () => data.value?.topic.title ?? t("topic.lessons") });
</script>
<template>
  <UiTopicOverview :details="data" :load-failed="!!error" @retry="refresh()" />
</template>
