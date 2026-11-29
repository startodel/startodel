<script setup lang="ts">
const { user } = useUserSession();
const rememberLanguage = useSignInLanguage();
</script>
<template>
  <UiRoot>
    <UiSiteLayout :user="user ?? undefined" @sign-in="rememberLanguage"><slot /></UiSiteLayout>
  </UiRoot>
</template>
