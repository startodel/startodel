<script setup lang="ts">
definePageMeta({ layout: "site" });
const { t } = useI18n();
const rememberLanguage = useSignInLanguage();
usePublicHead(t("home.title"), t("home.description"), "/");
const route = useRoute();
const { data: track } = await useFeaturedTrack();
</script>
<template>
  <UiLanding :track="track" :error="route.query.error !== undefined" @sign-in="rememberLanguage" />
</template>
