<script setup lang="ts">
import { isPublicPage } from "../shared/public-pages";
import { provideLearningRadio } from "./radio/station";
const { fetch: fetchSession, user } = useUserSession();
const radio = provideLearningRadio();
const stopRadio = () => radio.stop();
const { locale, t } = useI18n();
const route = useRoute();
usePublicOrigin();
if (import.meta.client) {
  // A Session can change while the Nuxt application is still mounted.
  watch(
    () => user.value?.id,
    (id) => {
      stopRadio();
      radio.preferences(id);
    },
    { flush: "sync" },
  );
  watch(
    () => route.meta.layout,
    (layout) => {
      if (layout !== "app") stopRadio();
    },
  );
  onMounted(() => {
    radio.preferences(user.value?.id);
    window.addEventListener("pagehide", stopRadio);
  });
  onBeforeUnmount(() => {
    window.removeEventListener("pagehide", stopRadio);
    stopRadio();
  });
}
onMounted(() => {
  if (isPublicPage(route.path)) void fetchSession();
});
useHead(() => {
  const brand = t("brand");
  return {
    htmlAttrs: { lang: locale.value },
    titleTemplate: (title) => (title ? `${title} · ${brand}` : brand),
  };
});
</script>
<template>
  <NuxtLayout><NuxtPage :page-key="(pageRoute) => pageRoute.path" /></NuxtLayout>
</template>
