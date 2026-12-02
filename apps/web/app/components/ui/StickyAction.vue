<script setup lang="ts">
/**
 * The action of a long page, kept in reach at the bottom edge while the reader is between the
 * two places where the page shows it in full. Put it last in the element it should travel
 * with. `open` comes from useScrolledBetween and starts false, so the bar is absent on the
 * server and without JavaScript. While closed it is out of the focus order.
 */
defineProps<{ open: boolean; label: string; title?: string; text?: string }>();
</script>
<template>
  <div class="s-sticky-action" :class="{ 'is-open': open }">
    <aside class="s-sticky-action__bar" :aria-label="label" :inert="open ? undefined : true">
      <div class="s-page s-sticky-action__inner">
        <p v-if="title || text" class="s-sticky-action__copy">
          <strong v-if="title" class="s-sticky-action__title">{{ title }}</strong>
          <span v-if="text" class="s-sticky-action__text">{{ text }}</span>
        </p>
        <div class="s-sticky-action__action"><slot /></div>
      </div>
    </aside>
  </div>
</template>
<style scoped>
/* A line of no height that sticks to the bottom edge. The bar hangs above it, so it takes no room. */
.s-sticky-action {
  position: sticky;
  bottom: 0;
  z-index: var(--s-z-nav);
  height: 0;
}
.s-sticky-action__bar {
  position: absolute;
  inset: auto 0 0;
  border-top: 1px solid var(--s-line-strong);
  background: var(--s-raised);
  box-shadow: 0 -8px 20px -16px var(--s-shadow-edge);
  translate: 0 100%;
  visibility: hidden;
  transition:
    translate var(--s-dur-2) var(--s-ease),
    visibility 0s var(--s-dur-2);
}
.s-sticky-action.is-open .s-sticky-action__bar {
  translate: 0;
  visibility: visible;
  transition:
    translate var(--s-dur-2) var(--s-ease),
    visibility 0s;
}
.s-sticky-action__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-4);
  padding-block: var(--s-3) max(var(--s-3), env(safe-area-inset-bottom));
}
.s-sticky-action__copy {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
}
.s-sticky-action__title,
.s-sticky-action__text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.s-sticky-action__title {
  display: none;
  font-weight: 600;
}
.s-sticky-action__text {
  color: var(--s-ink-3);
  font-size: var(--s-text-sm);
}
.s-sticky-action__action {
  flex: none;
  max-width: 100%;
}
@container s-main (min-width: 40rem) {
  .s-sticky-action__title {
    display: block;
  }
}
@media (prefers-reduced-motion: reduce) {
  .s-sticky-action__bar {
    transition: none;
  }
}
</style>
