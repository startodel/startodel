<script setup lang="ts">
import type { LessonDiffProps } from "./LessonDiff.vue";

const { title, ...diff } = defineProps<Omit<LessonDiffProps, "switcher"> & { title?: string }>();
const view = defineModel<"split" | "unified">("view", { default: "split" });
</script>
<template>
  <UiLessonDiff v-bind="diff" v-model:view="view">
    <template v-if="$slots.explanation" #explanation><slot name="explanation" /></template>
    <template #actions>
      <UiLessonExpand fullscreen :title="title || $t('block.comparison')">
        <UiLessonDiff v-bind="diff" v-model:view="view" />
      </UiLessonExpand>
    </template>
  </UiLessonDiff>
</template>
