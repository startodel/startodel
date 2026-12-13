<script setup lang="ts">
/** A Callout Block. The icon and the word name its kind. */
const props = withDefaults(
  defineProps<{ kind?: "gotcha" | "production" | "tip"; showKind?: boolean }>(),
  {
    kind: "tip",
    showKind: true,
  },
);
const { t } = useI18n();
</script>
<template>
  <aside class="s-callout" :class="{ 's-callout--standalone': showKind }">
    <p v-if="showKind" class="s-callout__kind">
      <UiIcon :name="props.kind" :size="14" />{{ t(`callout.${props.kind}`) }}
    </p>
    <div class="s-callout__body"><slot /></div>
  </aside>
</template>
<style scoped>
.s-callout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-2);
}
.s-callout--standalone {
  padding: var(--s-4) var(--s-5);
  border-radius: var(--s-radius-md);
  border: 1px solid var(--s-line);
  background: var(--s-raised);
}
.s-callout__kind {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
  font: 600 var(--s-text-xs) / 1 var(--s-font-mono);
  color: var(--s-amber);
}
.s-callout .s-callout__body :deep(.s-prose.s-prose--sm) {
  font-size: var(--s-text-lg);
  line-height: 1.6;
}
</style>
