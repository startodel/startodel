<script setup lang="ts">
withDefaults(
  defineProps<{
    providers?: { github: boolean; google: boolean };
    specimen?: boolean;
  }>(),
  { providers: () => ({ github: true, google: true }) },
);
const rememberLanguage = useSignInLanguage();
</script>
<template>
  <div class="s-provider-sign-in">
    <UiButton
      v-if="providers.github"
      :href="specimen ? '#github' : '/auth/github'"
      target="_self"
      icon="github"
      size="lg"
      @click="rememberLanguage"
      >{{ $t("login.signIn") }}</UiButton
    >
    <UiButton
      v-if="providers.google"
      :href="specimen ? '#google' : '/auth/google'"
      target="_self"
      icon="google"
      size="lg"
      @click="rememberLanguage"
      >{{ $t("signin.continueGoogle") }}</UiButton
    >
  </div>
</template>
<style scoped>
.s-provider-sign-in {
  display: grid;
  gap: var(--s-3);
}
</style>
