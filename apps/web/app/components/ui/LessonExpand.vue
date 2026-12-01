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
  min-height: 1.5rem;
  padding: 0 var(--s-2);
  border-radius: var(--s-radius-xs);
  font: 500 var(--s-text-2xs) / 1 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--s-ink-3);
}
.s-lesson-expand:hover {
  background: var(--s-sunken);
  color: var(--s-ink);
}
</style>
