<script setup lang="ts">
/** A legal document as a page of the site: the text with its version, and the language switch
 * beside it, because each language has its own text.
 */
defineProps<{
  title: string;
  markdown: string;
  version?: string;
  updated?: string;
  privacyLink?: boolean;
}>();
</script>
<template>
  <div class="s-page s-legal">
    <UiDocument :title="title" :markdown="markdown" :version="version" :updated="updated">
      <template #tools><UiLanguageSwitcher variant="inline" /></template>
      <NuxtLinkLocale v-if="privacyLink" to="/privacy" class="s-link">{{
        $t("legal.privacy")
      }}</NuxtLinkLocale>
    </UiDocument>
  </div>
</template>
<style scoped>
.s-legal {
  padding-block: var(--s-10) var(--s-16);
}
</style>
