<script setup lang="ts">
import { basePath } from "../../shared/locale";
const { user } = useUserSession();
const router = useRouter();
const consent = computed(() => router.currentRoute.value.meta.consent === true);
const logout = useLogout();
const hub = computed(() => basePath(router.currentRoute.value.path) === "/app");
</script>
<template>
  <UiRoot>
    <slot v-if="router.currentRoute.value.meta.boardWorkspace" />
    <UiFocusLayout
      v-else
      :home="user ? '/app' : '/'"
      :width="router.currentRoute.value.meta.wideFocus ? 'lg' : undefined"
      :user="user ?? undefined"
      :settings-to="hub ? '/settings' : undefined"
      @logout="logout"
    >
      <slot />
      <template v-if="consent" #footer>{{ $t("oauth.disconnectHint") }}</template>
    </UiFocusLayout>
  </UiRoot>
</template>
