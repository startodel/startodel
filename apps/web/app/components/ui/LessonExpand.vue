<script setup lang="ts">
defineProps<{ title: string; description?: string; fullscreen?: boolean }>();
</script>
<template>
  <UiModal :size="fullscreen ? 'fullscreen' : 'lg'" :title="title" :description="description">
    <template #trigger>
      <button type="button" class="s-lesson-expand">
        <UiIcon name="fit" :size="14" />{{ $t("ui.expand") }}
      </button>
    </template>
    <slot />
  </UiModal>
</template>
<style scoped>
.s-lesson-expand {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: var(--s-control-sm);
  padding: 0 var(--s-2);
  border-radius: var(--s-radius-xs);
  font: 500 var(--s-text-xs) / 1 var(--s-font-mono);
  color: var(--s-muted);
}
.s-lesson-expand:hover {
  background: var(--s-hover);
  color: var(--s-ink);
}
</style>
