<script setup lang="ts">
import type { IconName } from "../../ui-types/icons";
/**
 * One fact inside UiFacts: an optional tag, a title and a line of text in the slot. The title is
 * an `h3` unless `level` says the facts sit one level deeper, such as inside an exhibit.
 */
withDefaults(defineProps<{ title: string; tag?: string; icon?: IconName; level?: 3 | 4 }>(), {
  level: 3,
});
</script>
<template>
  <li class="s-fact">
    <span class="s-fact__trace" aria-hidden="true"><i class="s-fact__pad" /><i /></span>
    <p v-if="tag" class="s-label">{{ tag }}</p>
    <component :is="'h' + level" class="s-subtitle s-fact__title">
      <UiIcon v-if="icon" :name="icon" :size="18" />{{ title }}
    </component>
    <p class="s-fact__text"><slot /></p>
  </li>
</template>
<style scoped>
.s-fact {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: var(--s-2);
  min-width: 0;
}
.s-fact__trace {
  display: flex;
  align-items: center;
  height: 9px;
  margin-bottom: var(--s-2);
}
.s-fact__trace i:last-child {
  flex: 1;
  border-top: 2px solid var(--s-ink);
}
.s-fact__pad {
  display: none;
  flex: none;
  width: 9px;
  height: 9px;
  border: 1.5px solid var(--s-line-strong);
  border-radius: 50%;
}
.s-facts--off .s-fact__pad,
.s-facts--live .s-fact__pad {
  display: block;
}
.s-facts--off .s-fact__trace i:last-child {
  border-top: 1.5px dashed var(--s-line-strong);
}
.s-facts--live .s-fact__pad {
  border-color: var(--s-copper-fill);
  background: var(--s-copper-fill);
}
.s-facts--live .s-fact__trace i:last-child {
  border-top-color: var(--s-copper-fill);
}
.s-fact__title {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
.s-fact__title .s-icon {
  color: var(--s-copper);
}
.s-fact__text {
  max-width: 36ch;
  color: var(--s-ink-2);
  text-wrap: pretty;
}
</style>
