<script setup lang="ts">
import type { PublicBlock } from "@startodel/core";
defineProps<{ tag: string }>();
const { t } = useI18n();
const indexTag = useIndexTag();
const blocks = computed<PublicBlock[]>(() => [
  {
    type: "theory",
    id: "stream-buffer",
    title: t("home.lesson.theory"),
    markdown: t("home.lesson.theoryText"),
  },
  {
    type: "code",
    id: "stream-write",
    title: t("home.lesson.code"),
    language: "javascript",
    code: 'if (!stream.write(chunk)) {\n  await once(stream, "drain");\n}',
  },
  {
    type: "diagram",
    id: "stream-drain",
    title: t("home.lesson.diagram"),
    caption: t("home.lesson.caption"),
    source: 'flowchart LR\n  write["write(chunk)"] --> pause["false"] --> drain["drain"]',
  },
]);
</script>
<template>
  <UiExhibit id="lesson" :tag="tag" :title="$t('home.lesson.title')" :text="$t('home.lesson.text')">
    <UiLessonReader
      lesson-id="home-streams"
      diagram-stage-height="7rem"
      :title="$t('home.lesson.sample')"
      :blocks="blocks"
    >
      <template #header>
        <header class="s-home-lesson__head">
          <p class="s-label">
            {{ indexTag("lesson", 1) }} · {{ $t("home.board.title") }} ·
            {{ $t("home.board.pressure") }}
          </p>
          <h4 class="s-heading s-home-lesson__title">{{ $t("home.lesson.sample") }}</h4>
        </header>
      </template>
    </UiLessonReader>
  </UiExhibit>
</template>
<style scoped>
.s-home-lesson__head {
  display: grid;
  gap: var(--s-2);
  padding-bottom: var(--s-4);
  border-bottom: 1px solid var(--s-line);
}
.s-home-lesson__title {
  font-size: clamp(var(--s-text-2xl), 5cqi, var(--s-text-3xl));
}
</style>
