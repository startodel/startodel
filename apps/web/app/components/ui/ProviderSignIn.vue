<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    providers?: { github: boolean; google: boolean };
    specimen?: boolean;
    returnTo?: string;
  }>(),
  { providers: () => ({ github: true, google: true }) },
);
function signInHref(provider: "github" | "google") {
  if (props.specimen) return "#" + provider;
  return (
    "/auth/" +
    provider +
    (props.returnTo ? "?" + new URLSearchParams({ returnTo: props.returnTo }) : "")
  );
}
const rememberLanguage = useSignInLanguage();
</script>
<template>
  <div class="s-provider-sign-in">
    <UiButton
      v-if="providers.github"
      :href="signInHref('github')"
      target="_self"
      icon="github"
      size="lg"
      @click="rememberLanguage"
      >{{ $t("login.signIn") }}</UiButton
    >
    <UiButton
      v-if="providers.google"
      :href="signInHref('google')"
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
