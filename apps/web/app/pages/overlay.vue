<script setup lang="ts">
import type { PublicOverlay } from "@startodel/core";
definePageMeta({ layout: "overlay" });
const { t } = useI18n();
usePublicHead(t("overlay.title"), t("overlay.description"), "/overlay");
const route = useRoute();
const demo = computed(() => route.query.demo === "1");
const { data, refresh, status } = await useFetch<PublicOverlay>("/api/public/overlay", {
  immediate: !demo.value,
  retry: 0,
  timeout: 8000,
  watch: false,
});
const lastGood = shallowRef(data.value);
watch(data, (value) => {
  if (value) lastGood.value = value;
});
function poll() {
  if (!demo.value && status.value !== "pending") void refresh();
}
let timer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  timer = setInterval(poll, 10000);
});
watch(demo, (value) => {
  if (!value) poll();
});
onBeforeUnmount(() => clearInterval(timer));
</script>
<template>
  <UiStreamOverlay :snapshot="lastGood" :demo="demo" />
</template>
