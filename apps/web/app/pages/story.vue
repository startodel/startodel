<script setup lang="ts">
definePageMeta({ layout: "site" });
const { t } = useI18n();
usePublicHead(t("story.overview.title"), t("story.description"), "/story");
</script>
<template>
  <UiStory />
</template>
