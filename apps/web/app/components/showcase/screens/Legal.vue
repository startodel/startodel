<script setup lang="ts">
import { sampleLegal } from "../sample";
</script>
<template>
  <ShowcaseSite>
    <UiLegalDocument
      :title="sampleLegal.title"
      :markdown="sampleLegal.body"
      :version="sampleLegal.version"
      :updated="sampleLegal.updated"
    />
  </ShowcaseSite>
</template>
