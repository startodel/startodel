<script setup lang="ts">
/**
 * A row of short facts, each under its own trace. `signal` says what the row carries. `off` is a
 * dashed trace from an open pad, for what is missing. `live` is a copper trace from a filled pad,
 * for what works. Without a signal each fact sits under a plain rule.
 */
withDefaults(
  defineProps<{
    signal?: "none" | "off" | "live";
    /** The number of facts in a row on a wide page. */
    columns?: 2 | 3 | 4;
    label?: string;
  }>(),
  { signal: "none", columns: 4 },
);
</script>
<template>
  <ul
    class="s-facts"
    :class="['s-facts--' + signal, 's-facts--' + columns]"
    role="list"
    :aria-label="label"
  >
    <slot />
  </ul>
</template>
<style scoped>
.s-facts {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-8) var(--s-6);
}
@container s-main (min-width: 34rem) {
  .s-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@container s-main (min-width: 62rem) {
  .s-facts--3 {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .s-facts--4 {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
</style>
