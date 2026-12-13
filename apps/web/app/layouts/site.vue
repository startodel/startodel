<script setup lang="ts">
import { basePath } from "../../shared/locale";
const route = useRoute();
const { user } = useUserSession();
const rememberLanguage = useSignInLanguage();
</script>
<template>
  <UiRoot>
    <UiSiteLayout
      :landing="basePath(route.path) === '/'"
      :user="user ?? undefined"
      @sign-in="rememberLanguage"
      ><slot
    /></UiSiteLayout>
  </UiRoot>
</template>
