<script setup lang="ts">
/** One setting on a ruled line: its name on the left and its control on the right. */
defineProps<{
  /** Omit it when the control names itself, as a switch does. */
  label?: string;
}>();
</script>
<template>
  <div class="s-settings-row">
    <span v-if="label">{{ label }}</span>
    <slot />
  </div>
</template>
<style scoped>
.s-settings-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-3);
  padding-bottom: var(--s-4);
  border-bottom: 1px solid var(--s-line);
  font-weight: 500;
}
</style>
