<script setup lang="ts">
import { signInReturnTo } from "../../../shared/return-to";
definePageMeta({ layout: "focus" });
const { data: available } = await useFetch("/api/auth/methods");
const actions = useEmailActions();
const route = useRoute();
const { t } = useI18n();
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
    :return-to="signInReturnTo(route.query.returnTo)"
    :providers="available"
    :actions="available?.email ? actions : undefined"
    :message="message"
    @verified="navigateTo(actions.destination.value, { external: true })"
  />
</template>
