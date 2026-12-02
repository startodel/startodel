<script setup lang="ts">
/**
 * The opening of a story page about one thing, such as a Public Track. The copy answers what it
 * is in one heading and one line, then holds the readouts and the action in the default slot.
 * The `aside` slot holds one plate. It sits beside the copy on a wide page and below it on a
 * narrow one.
 */
defineProps<{
  title: string;
  lead?: string;
  /** Language of the title and the lead, when it differs from the interface. */
  lang?: string;
}>();
</script>
<template>
  <header class="s-cover">
    <div class="s-page s-cover__inner">
      <div class="s-cover__copy">
        <div v-if="$slots.kicker" class="s-cover__kicker"><slot name="kicker" /></div>
        <h1 class="s-title s-cover__title" :lang="lang">{{ title }}</h1>
        <p v-if="lead" class="s-cover__lead" :lang="lang">{{ lead }}</p>
        <slot />
      </div>
      <div v-if="$slots.aside" class="s-cover__aside"><slot name="aside" /></div>
    </div>
  </header>
</template>
<style scoped>
.s-cover {
  background: var(--s-surface);
}
.s-cover__inner {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  gap: var(--s-8);
  padding-block: clamp(var(--s-8), 5cqi, var(--s-16));
}
.s-cover__copy {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: start;
  gap: var(--s-5);
  min-width: 0;
}
.s-cover__kicker {
  max-width: 100%;
  min-width: 0;
  color: var(--s-ink-3);
  font: 500 var(--s-text-sm) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
}
.s-cover__title {
  font-size: clamp(1.875rem, 4.2cqi, 2.875rem);
  line-height: 1.06;
  overflow-wrap: anywhere;
}
.s-cover__lead {
  max-width: 54ch;
  color: var(--s-ink-2);
  font-size: var(--s-text-lg);
  text-wrap: pretty;
}
.s-cover__aside {
  min-width: 0;
}
@container s-main (min-width: 58rem) {
  .s-cover__inner {
    grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
    gap: var(--s-12);
  }
}
</style>
