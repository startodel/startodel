<script setup lang="ts">
definePageMeta({ layout: "site" });
const { t } = useI18n();
const rememberLanguage = useSignInLanguage();
usePublicHead(t("login.title"), t("login.description"), "/");
const route = useRoute();
</script>
<template>
  <UiLanding :error="route.query.error !== undefined" @sign-in="rememberLanguage" />
</template>
