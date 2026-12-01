<script setup lang="ts">
import documents from "../../../utils/legal.generated.json";
const { locale } = useI18n();
const rules = computed(() => documents.rules[locale.value]);
</script>
<template>
  <ShowcaseSite>
    <UiLegalDocument
      :title="rules.title"
      :markdown="rules.body"
      :version="rules.version"
      :updated="rules.updated"
    />
  </ShowcaseSite>
</template>
