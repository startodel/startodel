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
  gap: var(--s-6);
}
.lesson__blocks {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-6);
  min-width: 0;
}
.lesson__aside {
  display: none;
}
.lesson__end {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-5);

  padding-top: var(--s-5);
  border-top: 1px solid var(--s-line);
}
@container s-main (width > 56rem) {
  .lesson__layout {
    grid-template-columns: minmax(0, 1fr) 13rem;
  }
  .lesson__aside {
    display: block;
    position: sticky;
    top: calc(var(--s-sticky-top, 0px) + 5rem);
    align-self: start;
    max-height: calc(100dvh - 7rem);
    overflow: auto;
  }
}
</style>
