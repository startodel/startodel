<template>
  <div class="lesson__layout">
    <div class="lesson__blocks">
      <slot />
      <footer v-if="$slots.end" class="lesson__end"><slot name="end" /></footer>
    </div>
    <aside v-if="$slots.aside" class="lesson__aside"><slot name="aside" /></aside>
  </div>
</template>
<style scoped>
.lesson__layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-10);
}
.lesson__blocks {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-10);
  min-width: 0;
}
.lesson__aside {
  display: none;
}
.lesson__end {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-5);
  max-width: var(--s-read-measure);
  padding-top: var(--s-5);
  border-top: 1px solid var(--s-line);
}
@container s-main (width > 46rem) {
  .lesson__end,
  :slotted(.lesson__terms) {
    margin-inline-start: calc(var(--s-block-margin) + var(--s-6));
  }
}
@container s-main (max-width: 46rem) {
  .lesson__blocks {
    gap: var(--s-8);
  }
}
.lesson__end :deep(.s-button) {
  white-space: normal;
  overflow-wrap: anywhere;
}
@container s-main (min-width: 66rem) {
  .lesson__layout {
    grid-template-columns: minmax(0, 1fr) 15rem;
  }
  .lesson__aside {
    display: block;
    position: sticky;
    top: calc(var(--s-sticky-top, 0px) + 5rem);
    align-self: start;
  }
}
</style>
