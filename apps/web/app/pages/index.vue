<script setup lang="ts">
definePageMeta({ layout: "site" });
const { t } = useI18n();
const rememberLanguage = useSignInLanguage();
usePublicHead(t("home.title"), t("home.description"), "/");
const route = useRoute();
</script>
<template>
  <UiLanding :error="route.query.error !== undefined" @sign-in="rememberLanguage" />
</template>
