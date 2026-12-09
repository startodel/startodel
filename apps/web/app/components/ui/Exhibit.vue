<script setup lang="ts">
/**
 * A working part of the product shown on a story page. The caption names the part in a line or
 * two. The stage holds the real component, which sizes itself to the stage as it would to a page.
 * `live` fills the pad once the part carries signal, and `status` says in words what it carries.
 */
defineProps<{
  id?: string;
  /** A short designator, such as the number of the part within its chapter. */
  tag?: string;
  title: string;
  /** The title is an `h3` unless the exhibit sits directly under the page heading. */
  heading?: "h2" | "h3";
  text?: string;
  live?: boolean;
  /** The state of the part in a few words. It is announced when it changes. */
  status?: string;
  /** A plate above the stage that names the sample on it. */
  label?: string;
  /** Let the part fill the stage edge to edge. For boards. */
  flush?: boolean;
}>();
</script>
<template>
  <article :id="id" class="s-exhibit" :class="{ 'is-live': live }">
    <header class="s-exhibit__caption">
      <p v-if="tag" class="s-exhibit__tag">
        <span class="s-exhibit__pad" aria-hidden="true" />{{ tag }}
      </p>
      <component :is="heading ?? 'h3'" class="s-subtitle s-exhibit__title">{{ title }}</component>
      <p v-if="text" class="s-exhibit__text">{{ text }}</p>
      <p v-if="status" class="s-exhibit__status" role="status">{{ status }}</p>
      <div v-if="$slots.note" class="s-exhibit__note"><slot name="note" /></div>
    </header>
    <div class="s-exhibit__stage">
      <p v-if="label" class="s-label s-exhibit__label">{{ label }}</p>
      <div class="s-exhibit__body" :class="{ 's-exhibit__body--flush': flush }"><slot /></div>
    </div>
  </article>
</template>
<style scoped>
.s-exhibit {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-5);
  scroll-margin-top: 4.5rem;
}
.s-exhibit + .s-exhibit {
  padding-top: clamp(var(--s-8), 4cqi, var(--s-12));
  border-top: 1px solid var(--s-line);
}
.s-exhibit__caption {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: var(--s-2);
}
.s-exhibit__tag {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  color: var(--s-ink-3);
  font: 600 var(--s-text-xs) / 1.2 var(--s-font-mono);
  font-stretch: 75%;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.1em;
}
.s-exhibit__pad {
  width: 9px;
  height: 9px;
  border: 1.5px solid var(--s-line-strong);
  border-radius: 50%;
  transition:
    background-color var(--s-dur-2) var(--s-ease),
    border-color var(--s-dur-2) var(--s-ease),
    box-shadow var(--s-dur-3) var(--s-ease);
}
.s-exhibit.is-live .s-exhibit__tag {
  color: var(--s-copper);
}
.s-exhibit.is-live .s-exhibit__pad {
  border-color: var(--s-copper-fill);
  background: var(--s-copper-fill);
  box-shadow: var(--s-glow);
}
.s-exhibit__title {
  font-size: var(--s-text-2xl);
  line-height: 1.15;
}
.s-exhibit__text {
  max-width: 46ch;
  color: var(--s-ink-2);
  text-wrap: pretty;
}
.s-exhibit__status {
  max-width: 46ch;
  margin-top: var(--s-1);
  padding-inline-start: var(--s-3);
  border-inline-start: 2px dashed var(--s-line-strong);
  font-size: var(--s-text-sm);
  font-weight: 600;
}
.s-exhibit.is-live .s-exhibit__status {
  border-inline-start: 2px solid var(--s-copper-fill);
}
.s-exhibit__note {
  margin-top: var(--s-2);
}
.s-exhibit__stage {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-md);
  background: var(--s-surface);
  box-shadow: var(--s-shadow-1);
}
.s-exhibit__label {
  padding: var(--s-3) var(--s-5);
  border-bottom: 1px solid var(--s-line);
}
/* The stage is the main column of the part on it, so the part lays itself out by this width. */
.s-exhibit__body {
  container: s-main / inline-size;
  padding: var(--s-5);
}
.s-exhibit__body--flush {
  padding: 0;
}
@container s-main (min-width: 60rem) {
  .s-exhibit {
    grid-template-columns: minmax(0, 4fr) minmax(0, 8fr);
    gap: var(--s-12);
  }
  .s-exhibit__caption {
    position: sticky;
    top: 5rem;
    align-self: start;
  }
}
</style>
