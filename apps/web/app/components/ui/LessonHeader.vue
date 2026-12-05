<script setup lang="ts">
defineProps<{
  title: string;
  minutes: number;
  lang?: string;
  /** Canonical public URL, shown to the right of the title. */
  share?: { url: string; title: string };
}>();
</script>
<template>
  <UiPageHeader :title="title" voice="content" :lang="lang">
    <template v-if="share" #titleActions>
      <UiShare v-bind="share" />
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
</style>
