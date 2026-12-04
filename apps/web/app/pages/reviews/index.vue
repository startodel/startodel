<script setup lang="ts">
definePageMeta({ layout: "app" });
const { t } = useI18n();
useHead({ title: t("nav.reviews") });
const { data, error, refresh } = await useReviewQueue();
</script>
<template>
  <UiReviewsOverview :data="data" :load-failed="!!error" @retry="refresh()" />
</template>
