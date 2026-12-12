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
  <UiPageHeader class="lesson-heading" :title="title" voice="content" :lang="lang">
    <template v-if="share" #titleActions>
      <UiShare v-bind="share" />
    </template>
    <template v-if="mastery !== undefined" #actions>
      <UiMasteryRing :level="mastery" size="lg" named />
    </template>
    <template #meta>
      <span class="lesson-meta">
        {{ $t("lesson.minutes", { n: $n(minutes) }) }}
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
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s-2);
}
.lesson-meta :deep(a) {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 0.18em;
}
.lesson-heading.s-page-header {
  align-items: center;
  padding-bottom: 0;
  border-bottom: 0;
}
@container s-main (max-width:34rem) {
  .lesson-heading.s-page-header :deep(.s-page-header__main) {
    display: contents;
  }
  .lesson-heading :deep(.s-page-header__main > .s-page-header__title) {
    flex-basis: 100%;
  }
  .lesson-heading.s-page-header :deep(.s-page-header__actions) {
    margin-inline-start: auto;
  }
  .lesson-heading :deep(.s-mastery__ring) {
    --_diameter: 2rem;
  }
  .lesson-heading.s-page-header :deep(.s-mastery__name) {
    font-size: var(--s-text-sm);
  }
  .lesson-heading.s-page-header {
    column-gap: var(--s-2);
  }
}
</style>
