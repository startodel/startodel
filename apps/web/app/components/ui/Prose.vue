<script setup lang="ts">
import type { TermProse } from "../../utils/markdown";
/** Markdown from Lesson content. The renderer escapes HTML and keeps only HTTP(S) links. */
const props = defineProps<{ markdown: string; termProse?: TermProse; size?: "md" | "sm" }>();
const { t } = useI18n();
const html = computed(() =>
  props.termProse
    ? renderTermProse(props.termProse.tokens, t("lesson.image"), props.termProse.prefix, (term) =>
        t("lesson.defineTerm", { term }),
      )
    : renderMarkdown(props.markdown, t("lesson.image")),
);
</script>
<template>
  <div class="s-prose" :class="{ 's-prose--sm': size === 'sm' }" v-html="html" />
</template>
