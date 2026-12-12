<script setup lang="ts">
import type { IconName } from "../../ui-types/icons";
withDefaults(
  defineProps<{
    tone?: "neutral" | "stone" | "sage" | "ochre" | "oxide";
    variant?: "soft" | "outline" | "solid";
    icon?: IconName;
    pad?: boolean;
  }>(),
  { tone: "neutral", variant: "soft" },
);
</script>
<template>
  <span class="s-badge" :class="['s-badge--' + tone, 's-badge--' + variant]">
    <i v-if="pad" class="s-badge__pad" aria-hidden="true" /><UiIcon
      v-if="icon"
      :name="icon"
      :size="12"
    /><slot />
  </span>
</template>
<style scoped>
.s-badge {
  --_ink: var(--s-muted);
  --_soft: var(--s-well);
  --_line: var(--s-line-strong);
  display: inline-flex;
  align-items: center;
  gap: 0.3125rem;
  min-height: 1.25rem;
  padding: 0.125rem var(--s-2);
  border: 1px solid transparent;
  border-radius: var(--s-radius-pill);
  background: var(--_soft);
  color: var(--_ink);
  font: 520 var(--s-text-sm) / 1.4 var(--s-font-read);
  white-space: nowrap;
}
.s-badge--stone {
  --_ink: var(--s-stone);
  --_soft: var(--s-selected);
  --_line: var(--s-line);
}
.s-badge--sage {
  --_ink: var(--s-sage);
  --_soft: var(--s-success);
  --_line: var(--s-line);
}
.s-badge--ochre {
  --_ink: var(--s-ochre);
  --_soft: var(--s-warning);
  --_line: var(--s-line);
}
.s-badge--oxide {
  --_ink: var(--s-oxide);
  --_soft: var(--s-error);
  --_line: var(--s-line);
}
.s-badge--outline {
  border-color: var(--_line);
  background: transparent;
}
.s-badge--solid {
  background: var(--s-solid);
  color: var(--s-on-solid);
}
.s-badge__pad {
  width: 0.375rem;
  height: 0.375rem;
  border-radius: 50%;
  background: currentColor;
}
</style>
