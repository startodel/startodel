<script setup lang="ts">
defineProps<{
  title: string;
  mastery?: number;
  minutes: number;
  lang?: string;
  /** Canonical public URL, shown to the right of the title. */
  share?: { url: string; title: string };
}>();
</script>
<template>
  <UiPageHeader class="lesson-heading s-lesson-grid" :title="title" voice="content" :lang="lang">
    <template v-if="share" #titleActions>
      <UiShare v-bind="share" />
    </template>
    <template v-if="mastery !== undefined" #actions>
      <UiMasteryRing :level="mastery" size="lg" named />
    </template>
    <template #meta>
      <span class="lesson-meta">
        <UiIcon name="clock" />{{ $t("lesson.minutes", { n: $n(minutes) }) }}
        <template v-if="$slots.default">
          <span aria-hidden="true">·</span>
          <slot />
        </template>
      </span>
    </template>
  </UiPageHeader>
</template>
<style scoped>
.lesson-meta {
  min-width: 0;
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-2);
}
.lesson-meta :deep(a) {
  display: inline-flex;
  align-items: center;
  min-width: var(--s-control-sm);
  min-height: var(--s-control-sm);
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 0.18em;
}
.lesson-heading.s-page-header {
  align-items: center;
  gap: var(--s-3);
  padding-bottom: 0;
  border-bottom: 0;
}
@container s-main (width > 56rem) {
  .lesson-heading.s-page-header {
    display: grid;
    gap: var(--s-6);
    align-items: start;
  }
  .lesson-heading :deep(.s-page-header__actions) {
    align-items: center;
    min-height: var(--s-control-md);
  }
}
@container s-main (max-width: 56rem) {
  .lesson-heading.s-page-header {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    column-gap: var(--s-3);
  }
  .lesson-heading.s-page-header :deep(.s-page-header__main),
  .lesson-heading.s-page-header :deep(.s-page-header__title-row) {
    display: contents;
  }
  .lesson-heading :deep(.s-page-header__title) {
    grid-column: 1 / -1;
  }
  .lesson-heading :deep(.s-page-header__meta) {
    grid-row: 2;
    grid-column: 1;
  }
  .lesson-heading:not(:has(.s-page-header__actions)) :deep(.s-page-header__meta) {
    grid-column: 1 / 3;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .lesson-heading :deep(.s-page-header__actions) {
    min-width: 0;
    grid-column: 2;
    grid-row: 2;
  }
  .lesson-heading :deep(.s-page-header__title-actions) {
    grid-column: 3;
    grid-row: 2;
  }
  .lesson-heading :deep(.s-mastery__ring) {
    --_diameter: 2rem;
  }
  .lesson-heading.s-page-header :deep(.s-mastery__name) {
    font-size: var(--s-text-sm);
  }
  .lesson-heading.s-page-header :deep(.s-mastery) {
    gap: var(--s-2);
  }
}
@container s-main (max-width: 22rem) {
  .lesson-heading.s-page-header {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--s-2);
  }
  .lesson-heading:not(:has(.s-page-header__actions)) :deep(.s-page-header__meta) {
    grid-column: 1;
  }
  .lesson-heading.s-page-header :deep(.s-page-header__actions) {
    grid-row: 3;
    grid-column: 1;
  }
  .lesson-heading.s-page-header :deep(.s-page-header__title-actions) {
    grid-column: 2;
    grid-row: 2 / span 2;
  }
}
</style>
