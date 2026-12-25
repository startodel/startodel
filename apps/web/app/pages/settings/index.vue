<script setup lang="ts">
import { settingsDestination, settingsOrigin } from "../../ui-types/product-space";
import type { PublicProfilePatch } from "@startodel/core";
import { activeConnections } from "../../utils/connect-agents";
definePageMeta({ layout: "workspace" });
const { t } = useI18n();
useHead({ title: t("nav.settings") });
const me = useMe();
const session = useUserSession();
const {
  data: methods,
  refresh: refreshMethods,
  error: methodsError,
} = await useFetch("/api/sign-in");
const { data: available } = await useFetch("/api/auth/methods");
const emailActions = useEmailActions(true);
const signInError = useSignInError();
const route = useRoute();
const methodMessage = ref(
  route.query.error === "conflict"
    ? t("signin.conflict")
    : route.query.error
      ? t("login.error")
      : "",
);
async function unlink(provider: "github" | "google") {
  methodMessage.value = "";
  try {
    await $fetch(`/api/sign-in/${provider}`, { method: "DELETE" });
    await refreshMethods();
    await session.fetch();
    me.value = await fetchMe();
  } catch (e) {
    methodMessage.value = signInError(e);
  }
}
const {
  data: settings,
  refresh: refreshSettings,
  error: settingsError,
} = await useFetch("/api/profile/public");
async function saveProfile(patch: PublicProfilePatch) {
  await $fetch("/api/profile/public", { method: "PATCH", body: patch });
  await refreshSettings();
  me.value = await fetchMe();
}
const request = useRequestFetch();
const {
  data: connections,
  error: connectionsError,
  refresh: refreshConnections,
} = await useAsyncData("settings-connections", async () => {
  const [apps, tokens] = await Promise.all([
    request("/api/connections"),
    request("/api/mcp-tokens"),
  ]);
  return activeConnections(apps, tokens);
});
const busy = ref(false);
const actionError = ref("");
async function removeAccess(via: "oauth" | "token", id: string) {
  if (busy.value) return;
  busy.value = true;
  actionError.value = "";
  try {
    if (via === "oauth") await $fetch(`/api/connections/${id}`, { method: "DELETE" });
    else await $fetch(`/api/mcp-tokens/${id}`, { method: "DELETE" });
    await refreshConnections();
  } catch {
    actionError.value = via === "oauth" ? t("common.error") : t("token.revokeError");
  } finally {
    busy.value = false;
  }
}
const logout = useLogout();
</script>
<template>
  <UiSettings @logout="logout">
    <template #connections>
      <UiNotice v-if="connectionsError" tone="danger" :title="$t('settings.connectionsError')">
        <template #actions
          ><UiButton @click="refreshConnections()">{{ $t("common.retry") }}</UiButton></template
        >
      </UiNotice>
      <UiConnections
        v-else-if="connections"
        :connections="connections"
        :connect-to="settingsDestination('/settings/connect', settingsOrigin(route.query.from))"
        :busy="busy"
        @disconnect="removeAccess('oauth', $event)"
        @revoke="removeAccess('token', $event)"
      />
      <UiSkeletonList v-else variant="table" />
      <UiNotice v-if="actionError" tone="danger" :title="actionError" />
    </template>
    <template #sign-in>
      <UiSignInMethods
        v-if="methods"
        :methods="methods"
        :providers="available"
        :actions="available?.email ? emailActions : undefined"
        @changed="refreshMethods()"
        @unlink="unlink"
      />
      <UiNotice
        v-if="methodsError || methodMessage"
        tone="danger"
        :title="methodMessage || $t('common.error')"
      />
    </template>
    <template #public-profile>
      <UiPublicProfileSettings v-if="settings" :settings="settings" :save="saveProfile" />
      <UiNotice v-else-if="settingsError" tone="danger" :title="$t('common.error')"
        ><template #actions
          ><UiButton @click="refreshSettings()">{{ $t("common.retry") }}</UiButton></template
        ></UiNotice
      >
    </template>
  </UiSettings>
</template>
