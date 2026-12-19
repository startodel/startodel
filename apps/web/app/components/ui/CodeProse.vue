<script setup lang="ts">
const props = defineProps<{ markdown: string; size?: "md" | "sm"; lang?: string }>();
const parts = computed(() => fencedParts(props.markdown));
</script>
<template>
  <div class="s-code-prose s-stack" :lang="lang">
    <template v-for="(part, index) in parts" :key="index">
      <UiProse v-if="'markdown' in part" :markdown="part.markdown" :size="size" />
      <UiCodeViewer v-else v-bind="part" :line-numbers="false" />
    </template>
  </div>
</template>
