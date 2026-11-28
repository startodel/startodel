<script setup lang="ts">
/** One group of Settings: a heading with an optional note, beside its controls on a wide page. */
defineProps<{ title: string; text?: string }>();
</script>
<template>
  <section class="s-settings-group">
    <header class="s-settings-group__head">
      <h2 class="s-settings-group__title">{{ title }}</h2>
      <p v-if="text" class="s-settings-group__text">{{ text }}</p>
    </header>
    <div class="s-settings-group__body"><slot /></div>
  </section>
</template>
<style scoped>
.s-settings-group {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-5);
  padding-top: var(--s-8);
  border-top: 1px solid var(--s-line-strong);
}
/* The page header already draws a rule above the first group. */
.s-settings-group:first-of-type {
  padding-top: 0;
  border-top: 0;
}
.s-settings-group__head {
  display: grid;
  align-content: start;
  gap: var(--s-2);
}
.s-settings-group__title {
  font: 600 var(--s-text-xl) / 1.2 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: -0.025em;
}
.s-settings-group__text {
  font-size: var(--s-text-sm);
  color: var(--s-ink-2);
}
.s-settings-group__body {
  display: grid;
  gap: var(--s-5);
  min-width: 0;
}
@container s-main (min-width: 52rem) {
  .s-settings-group {
    grid-template-columns: 15rem minmax(0, 1fr);
    gap: var(--s-10);
  }
}
</style>
