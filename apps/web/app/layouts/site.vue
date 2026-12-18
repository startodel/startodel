<script setup lang="ts">
import { basePath } from "../../shared/locale";
import { trackReturnTo } from "../../shared/return-to";
const route = useRoute();
const { user } = useUserSession();
const rememberLanguage = useSignInLanguage();
// The header returns to this shared Track or Lesson. Start Track keeps the start query.
const signIn = computed(() => {
  const returnTo = trackReturnTo(route.path);
  return returnTo ? { path: "/signin", query: { returnTo } } : undefined;
});
</script>
<template>
  <UiRoot>
    <UiSiteLayout
      :landing="basePath(route.path) === '/'"
      :user="user ?? undefined"
      :sign-in="signIn"
      @sign-in="rememberLanguage"
      ><slot
    /></UiSiteLayout>
  </UiRoot>
</template>
