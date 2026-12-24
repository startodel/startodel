<script setup lang="ts">
import { isUuid } from "@startodel/core";
import { publishedScene, type BoardView } from "../../ui-types/board-workspace";

definePageMeta({ layout: "focus", boardWorkspace: true });
const { path, params } = useRoute();
const version = String(params.version);
// Only the camera and local selection follow the reader between languages.
const view = useState<BoardView>("board-version-view:" + version, () => ({}));
const { t } = useI18n();
const { data, error, refresh, clear, status } = await useAsyncData(
  "board-version:" + path,
  () => $fetch(`/api/public/boards/${version}`, { retry: 0, timeout: 15000, cache: "no-store" }),
  {
    // NuxtPage remounts by path. Fetch on every client mount, including history
    // navigation to a language whose async data already succeeded.
    lazy: true,
    immediate: isUuid(version),
    getCachedData: (key, app) => (app.isHydrating ? app.payload.data[key] : undefined),
  },
);
const missing = computed(() => !isUuid(version) || error.value?.statusCode === 404);
if (import.meta.server && !data.value)
  setResponseStatus(useRequestEvent()!, missing.value ? 404 : 503);
const scene = computed(() =>
  status.value === "success" && data.value ? publishedScene(version, data.value) : undefined,
);
useHeadSafe(() => ({
  title: scene.value?.name ?? (missing.value ? t("common.notFound") : t("boards.load")),
  meta: [
    { name: "robots", content: "noindex,nofollow,noarchive" },
    { name: "referrer", content: "no-referrer" },
  ],
}));

// Do not restore a previously authorized snapshot from browser history.
function checkAccess() {
  if (!document.hidden && isUuid(version)) {
    clear();
    void refresh();
  }
}
function historyChange() {
  // Back changes the address before the router can mount the next locale.
  if (location.pathname !== path) clear();
  else checkAccess();
}
function restore(event: PageTransitionEvent) {
  if (event.persisted) checkAccess();
}
onMounted(() => {
  window.addEventListener("popstate", historyChange);
  window.addEventListener("pagehide", clear);
  window.addEventListener("pageshow", restore);
  document.addEventListener("visibilitychange", checkAccess);
});
onBeforeUnmount(() => {
  window.removeEventListener("popstate", historyChange);
  window.removeEventListener("pagehide", clear);
  window.removeEventListener("pageshow", restore);
  document.removeEventListener("visibilitychange", checkAccess);
});
</script>
<template>
  <UiBoardWorkspace v-if="scene" v-model:view="view" :scene="scene" status="saved" />
  <main v-else class="s-page s-stack">
    <h1 v-if="missing" class="s-title">{{ $t("common.notFound") }}</h1>
    <UiNotice v-else-if="error && status !== 'pending'" tone="danger" :title="$t('boards.load')">
      <template #actions><UiButton @click="refresh()">{{ $t("common.retry") }}</UiButton></template>
    </UiNotice>
    <UiSkeletonList v-else />
  </main>
</template>
