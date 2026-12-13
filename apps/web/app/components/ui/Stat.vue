<script setup lang="ts">
defineProps<{ label: string; value?: string | number; unit?: string; live?: boolean }>();
</script>
<template>
  <div class="s-stat" :class="{ 's-stat--live': live }">
    <dt class="s-stat__label s-eyebrow">{{ label }}</dt>
    <dd v-if="value === undefined" class="s-stat__value s-stat__value--empty">
      {{ $t("common.noData") }}
    </dd>
    <dd v-else class="s-stat__value">
      {{ value }}<span v-if="unit" class="s-stat__unit">{{ unit }}</span>
    </dd>
    <dd v-if="$slots.default" class="s-stat__hint"><slot /></dd>
  </div>
</template>
<style scoped>
.s-stat {
  display: grid;
  gap: var(--s-2);
  align-content: start;
  min-width: 0;
  padding-left: var(--s-3);
  border-left: 1px solid var(--s-line);
}
.s-stat--live {
  border-left: 2px solid var(--s-deep);
}
.s-stat__value {
  margin: 0;
  overflow-wrap: anywhere;
  font: 600 var(--s-text-3xl) / 1 var(--s-font-mono);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.04em;
  color: var(--s-ink);
}
.s-stat--live .s-stat__value {
  color: var(--s-stone);
}
.s-stat .s-stat__value--empty {
  align-self: center;
  font: 500 var(--s-text-md) / 1.4 var(--s-font-read);
  color: var(--s-muted);
  letter-spacing: normal;
}
.s-stat__unit {
  margin-left: 0.25rem;
  font-size: var(--s-text-sm);
  font-weight: 500;
  letter-spacing: 0;
  color: var(--s-muted);
}
.s-stat__hint {
  margin: 0;
  overflow-wrap: anywhere;
  font-size: var(--s-text-sm);
  color: var(--s-muted);
}
</style>
