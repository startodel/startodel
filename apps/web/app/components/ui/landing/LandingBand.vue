<script setup lang="ts">
defineProps<{ title: string; wide?: boolean }>();
</script>
<template>
  <section class="home-band" :class="{ 'home-band--wide': wide }">
    <div class="s-page home-band__inner">
      <header class="home-band__head">
        <h2 class="s-title">{{ title }}</h2>
        <slot name="intro" />
      </header>
      <div class="home-band__body"><slot /></div>
      <div v-if="$slots.footer" class="home-band__footer"><slot name="footer" /></div>
    </div>
  </section>
</template>
<style scoped>
.home-band {
  padding-block: clamp(var(--s-8), 5cqi, var(--s-16));
  border-bottom: 1px solid var(--s-line);
  scroll-margin-top: 6rem;
}
.home-band:nth-child(even) {
  background: var(--s-surface);
}
.home-band__inner,
.home-band__head,
.home-band__body {
  display: grid;
  align-content: start;
  min-width: 0;
  gap: var(--s-4);
}
.home-band__inner {
  gap: var(--s-6);
}
.home-band__head :slotted(p),
.home-band__body :slotted(p) {
  max-width: 65ch;
  line-height: 1.55;
  color: var(--s-ink-2);
}
.home-band__inner :slotted(.home-list) {
  display: grid;
  gap: var(--s-2);
  padding-inline-start: var(--s-5);
  color: var(--s-ink-2);
  list-style: disc;
}
.home-band__footer {
  grid-column: 1 / -1;
  margin-top: var(--s-4);
}
@container s-main (min-width: 52rem) {
  .home-band__inner {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: var(--s-10);
  }
  .home-band--wide .home-band__inner {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--s-6);
  }
  .home-band--wide .home-band__head {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: var(--s-10);
    align-items: start;
  }
}
</style>
