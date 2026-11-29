<script setup lang="ts">
definePageMeta({ layout: "overlay" });
const { t } = useI18n();
usePublicHead(t("overlay.title"), t("overlay.description"), "/overlay");
</script>
<template>
  <UiStreamOverlay />
</template>
