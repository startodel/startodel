<script setup lang="ts">
const props = defineProps<{ text: string }>();
const InlineContent = () => inlineTextNodes(props.text);
</script>
<template>
  <span class="s-inline"><InlineContent /></span>
</template>
<style scoped>
.s-inline :deep(code) {
  padding: 0.0625em 0.3em;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-xs);
  background: var(--s-sunken);
  font: 500 0.84em / 1.3 var(--s-font-mono);
  font-stretch: 87.5%;
  overflow-wrap: anywhere;
}
</style>
