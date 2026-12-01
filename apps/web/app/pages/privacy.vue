<script setup lang="ts">
definePageMeta({ layout: "site" });
const doc = useLegalDocument("privacy");
</script>
<template>
  <UiLegalDocument
    :title="doc.title"
    :markdown="doc.body"
    :version="doc.version"
    :updated="doc.updated"
  />
</template>
