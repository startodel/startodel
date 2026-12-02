<script setup lang="ts">
/**
 * A short list of results, such as what a learner can do after a Track. Each item is a filled
 * pad with a check and one line of text, with an optional second line under it.
 */
defineProps<{
  items: { title: string; text?: string | null }[];
  label?: string;
  /** Language of the items, when it differs from the interface. */
  lang?: string;
}>();
</script>
<template>
  <ul class="s-checklist" role="list" :aria-label="label" :lang="lang">
    <li v-for="(item, i) in items" :key="i" class="s-checklist__item">
      <span class="s-checklist__pad" aria-hidden="true"><UiIcon name="check" :size="12" /></span>
      <span class="s-checklist__body">
        <span class="s-checklist__title"><UiInline :text="item.title" /></span>
        <span v-if="item.text" class="s-checklist__text">{{ item.text }}</span>
      </span>
    </li>
  </ul>
</template>
<style scoped>
.s-checklist {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-4);
}
.s-checklist__item {
  --_pad: 1.25rem;
  display: grid;
  grid-template-columns: var(--_pad) minmax(0, 1fr);
  gap: var(--s-3);
}
.s-checklist__pad {
  display: grid;
  place-items: center;
  width: var(--_pad);
  height: var(--_pad);
  margin-top: 0.125rem;
  border-radius: 50%;
  background: var(--s-copper-fill);
  color: var(--s-on-copper);
}
.s-checklist__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-1);
  min-width: 0;
  overflow-wrap: anywhere;
}
.s-checklist__title {
  font-weight: 600;
  line-height: 1.4;
  text-wrap: pretty;
}
.s-checklist__text {
  color: var(--s-ink-2);
  font-size: var(--s-text-sm);
  text-wrap: pretty;
}
</style>
