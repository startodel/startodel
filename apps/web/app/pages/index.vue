<script setup lang="ts">
definePageMeta({ layout: "site" });
const { t } = useI18n();
const rememberLanguage = useSignInLanguage();
usePublicHead(t("home.title"), t("home.description"), "/");
const route = useRoute();
const [{ data: featured }, { data: stars }] = await Promise.all([
  useFeaturedTrack(),
  useFetch("/api/github-stars"),
]);
</script>
<template>
  <UiLanding
    :track="featured?.track"
    :stars="stars?.count"
    :error="route.query.error !== undefined"
    @sign-in="rememberLanguage"
  />
</template>
