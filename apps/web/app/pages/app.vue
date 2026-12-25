<script setup lang="ts">
definePageMeta({ layout: "focus" });
const { t } = useI18n();
useHead(() => ({
  title: t("platformEntry.title"),
  meta: [{ name: "robots", content: "noindex" }],
}));
</script>
<template>
  <UiPageHeader :title="$t('platformEntry.title')">
    <template #meta>
      <nav :aria-label="$t('platformEntry.title')">
        <UiButton to="/dashboard">{{ $t("platformEntry.learning") }}</UiButton>
        <UiButton to="/boards">{{ $t("platformEntry.boards") }}</UiButton>
      </nav>
    </template>
  </UiPageHeader>
</template>
