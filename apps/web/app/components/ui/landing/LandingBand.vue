<script setup lang="ts">
defineProps<{ title: string }>();
</script>
<template>
  <section class="s-home-band">
    <div class="s-page s-home-band__inner">
      <header class="s-home-band__head">
        <h2 class="s-title">{{ title }}</h2>
        <slot name="intro" />
      </header>
      <div class="s-home-band__body"><slot /></div>
    </div>
  </section>
</template>
<style scoped>
.s-home-band {
  scroll-margin-top: 3.5rem;
  padding-block: clamp(var(--s-10), 5cqi, var(--s-16));
  border-top: 1px solid var(--s-line);
}
.s-home-band__inner,
.s-home-band__head,
.s-home-band__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: var(--s-4);
}
.s-home-band__inner {
  gap: var(--s-6);
}
.s-home-band__head :slotted(p) {
  color: var(--s-ink-2);
  max-width: 40ch;
}
@container s-main (min-width: 52rem) {
  .s-home-band__inner {
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: var(--s-12);
  }
}
</style>
