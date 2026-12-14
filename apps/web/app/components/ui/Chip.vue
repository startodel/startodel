<script setup lang="ts">
defineProps<{ removable?: boolean; tone?: "neutral" | "stone" }>();
defineEmits<{ remove: [] }>();
</script>
<template>
  <span class="s-chip" :class="'s-chip--' + (tone ?? 'neutral')">
    <slot /><button
      v-if="removable"
      type="button"
      class="s-chip__remove"
      :aria-label="$t('ui.remove')"
      @click="$emit('remove')"
    >
      <UiIcon name="x" :size="12" />
    </button>
  </span>
</template>
<style scoped>
.s-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: 1.5rem;
  padding: 0 var(--s-2);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-xs);
  background: var(--s-surface);
  color: var(--s-muted);
  font-size: var(--s-text-sm);
  line-height: 1.2;
  white-space: nowrap;
}
.s-chip--stone {
  background: var(--s-selected);
  color: var(--s-stone);
}
.s-chip__remove {
  display: grid;
  place-items: center;
  width: 1rem;
  height: 1rem;
  margin-right: -0.25rem;
  border-radius: var(--s-radius-xs);
  color: var(--s-muted);
}
@media (pointer: coarse), (max-width: 26rem) {
  .s-chip__remove {
    width: var(--s-control-sm);
    height: var(--s-control-sm);
  }
}
.s-chip__remove:hover {
  background: var(--s-hover);
  color: var(--s-ink);
}
</style>
