<script setup lang="ts">
import { isPublicPage } from "../shared/public-pages";
const { fetch: fetchSession } = useUserSession();
const { locale, t } = useI18n();
const route = useRoute();
usePublicOrigin();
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
  <NuxtLayout>
    <!-- Both Track sections share the same parent. The nested page changes with the tab. -->
    <NuxtPage
      :page-key="
        (pageRoute) =>
          pageRoute.meta.trackExercises
            ? pageRoute.path.replace(/\/exercises\/?$/, '')
            : pageRoute.path
      "
    />
  </NuxtLayout>
</template>
