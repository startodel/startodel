<script setup lang="ts">
definePageMeta({ layout: "focus" });
const { data: available } = await useFetch("/api/auth/methods");
const actions = useEmailActions();
const route = useRoute();
const { t } = useI18n();
const path = useLocalePath();
useHead({ title: () => t("nav.signIn") });
const message = computed(() =>
  route.query.error === "conflict"
    ? t("signin.conflict")
    : route.query.error
      ? t("login.error")
      : undefined,
);
</script>
<template>
  <UiSignInPanel
    :providers="available"
    :actions="available?.email ? actions : undefined"
    :message="message"
    @verified="navigateTo(path(actions.destination.value), { external: true })"
  />
</template>
