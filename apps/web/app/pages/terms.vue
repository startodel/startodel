<script setup lang="ts">
definePageMeta({ layout: "site" });
const doc = useLegalDocument("terms");
</script>
<template>
  <UiLegalDocument
    privacy-link
    :title="doc.title"
    :markdown="doc.body"
    :version="doc.version"
    :updated="doc.updated"
  />
</template>
