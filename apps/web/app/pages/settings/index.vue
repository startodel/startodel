<script setup lang="ts">
import type { PublicProfilePatch } from "@startodel/core";
definePageMeta({ layout: "app" });
const { t } = useI18n();
useHead({ title: t("nav.settings") });
const {
  tokens,
  listError,
  refresh,
  status,
  name,
  endpoint,
  issued,
  busy,
  message,
  createToken,
  revokeToken,
} = useMcpTokens();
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
const {
  data: connections,
  error: connectionsError,
  refresh: refreshConnections,
} = await useFetch("/api/connections");
const disconnecting = ref(false);
const disconnectFailed = ref(false);
async function disconnect(id: string) {
  disconnecting.value = true;
  disconnectFailed.value = false;
  try {
    await $fetch("/api/connections/" + id, { method: "DELETE" });
    await refreshConnections();
  } catch {
    disconnectFailed.value = true;
  } finally {
    disconnecting.value = false;
  }
}
const logout = useLogout();
</script>
<template>
  <UiSettings :user="me?.user" :profile="me?.profile" edit-to="/onboarding" @logout="logout">
    <template #connections>
      <UiConnectedApps
        v-if="connections"
        :connections="connections"
        :busy="disconnecting"
        @disconnect="disconnect"
      />
      <UiNotice
        v-if="connectionsError || disconnectFailed"
        tone="danger"
        :title="$t('common.error')"
      />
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
    <template #tokens>
      <UiMcpTokens
        v-model:name="name"
        :tokens="tokens"
        :loading="status === 'pending' || status === 'idle'"
        :load-failed="!!listError"
        :issued="issued"
        :endpoint="endpoint"
        :busy="busy"
        :message="message"
        @create="createToken"
        @revoke="revokeToken"
        @retry="refresh()"
        @dismiss="issued = undefined"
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
