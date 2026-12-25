<script setup lang="ts">
import { basePath } from "../../shared/locale";
import { settingsOrigin } from "../ui-types/product-space";
import { isFirstTrackConnect } from "../utils/connect-agents";
const route = useRoute();
const { user } = useUserSession();
const logout = useLogout();
const settings = computed(() => basePath(route.path).startsWith("/settings"));
const from = computed(() =>
  settings.value
    ? (settingsOrigin(route.query.from) ??
      (isFirstTrackConnect(route.query.learn) ? "learning" : undefined))
    : undefined,
);
</script>
<template>
  <UiRoot>
    <UiWorkspaceShell
      :kind="settings ? 'settings' : 'boards'"
      :from="from"
      :user="user ?? undefined"
      @logout="logout"
    >
      <slot />
    </UiWorkspaceShell>
  </UiRoot>
</template>
