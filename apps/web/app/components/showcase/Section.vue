<script setup lang="ts">
import { screenPath } from "./sample";
defineProps<{
  id: string;
  title: string;
  index?: number;
  /** Components of this section that are a whole screen. They are shown on the Screens page. */
  screens?: { screen: string; component: string; note: string }[];
}>();
</script>
<template>
  <section :id="id" class="section">
    <header class="section__head">
      <p v-if="index" class="section__index">{{ String(index).padStart(2, "0") }}</p>
      <h2 class="section__title">{{ title }}</h2>
      <p v-if="$slots.lead" class="section__lead"><slot name="lead" /></p>
    </header>
    <div class="section__body">
      <slot />
      <div v-if="screens?.length" class="section__screens">
        <p class="section__screens-label">Screens</p>
        <ul>
          <li v-for="entry in screens" :key="entry.component">
            <NuxtLinkLocale class="s-link s-mono" :to="screenPath(entry.screen)">{{
              entry.component
            }}</NuxtLinkLocale>
            <span>{{ entry.note }}</span>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>
<style scoped>
.section {
  scroll-margin-top: 4.5rem;
  padding-top: var(--s-12);
}
.section:first-of-type {
  padding-top: var(--s-8);
}
.section__head {
  display: grid;
  gap: var(--s-2);
  padding-bottom: var(--s-4);
  border-bottom: 1px solid var(--s-line-strong);
}
.section__index {
  font: 500 var(--s-text-2xs) / 1 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.1em;
  color: var(--s-copper);
}
.section__title {
  font: 600 var(--s-text-2xl) / 1.1 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: -0.03em;
}
.section__lead {
  max-width: 68ch;
  color: var(--s-ink-2);
  text-wrap: pretty;
}
.section__body {
  display: grid;
  gap: var(--s-6);
  padding-top: var(--s-6);
}
.section__screens {
  display: grid;
  gap: var(--s-2);
  padding: var(--s-4);
  border: 1px dashed var(--s-line-strong);
  border-radius: var(--s-radius-md);
}
.section__screens-label {
  font: 500 var(--s-text-2xs) / 1.5 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--s-ink);
}
.section__screens ul {
  display: grid;
  gap: var(--s-2);
  list-style: none;
}
.section__screens li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--s-1) var(--s-4);
  font-size: var(--s-text-sm);
  color: var(--s-ink-2);
}
</style>
