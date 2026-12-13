<script setup lang="ts">
import { blockIcon, type BlockKind } from "../../ui-types/lesson";
const indexTag = useIndexTag();
const props = defineProps<{
  /** The Block's position in the Lesson, from 1. */
  index: number;
  block: BlockKind;
  anchor?: string;
  /** Language of this Block's text. A fallback Block keeps the original language. */
  lang?: string;
}>();
const { t } = useI18n();
const designator = computed(() => indexTag("block", props.index));
const word = computed(() =>
  props.block.type === "callout"
    ? t(`callout.${props.block.variant}`)
    : t(`block.${props.block.type}`),
);
</script>
<template>
  <section
    :id="anchor"
    :tabindex="anchor ? -1 : undefined"
    class="s-block"
    :data-kind="block.type"
    :aria-label="`${designator}, ${word}`"
  >
    <div class="s-block__margin">
      <span aria-hidden="true" class="s-block__ref">{{ designator }}</span>
      <span aria-hidden="true" class="s-block__kind"
        ><UiIcon :name="blockIcon(block)" :size="18" />{{ word }}</span
      >
      <slot name="feedback" />
    </div>
    <div class="s-block__body" :lang="lang">
      <UiCallout v-if="block.type === 'callout'" :kind="block.variant" :show-kind="false">
        <slot />
      </UiCallout>
      <slot v-else />
    </div>
  </section>
</template>
<style scoped>
.s-block {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
  padding: var(--s-5) var(--s-6) var(--s-6);
  border-radius: var(--s-radius-md);
  border: 1px solid var(--s-line);
  background: var(--s-raised);
  scroll-margin-top: var(--s-block-offset, 5rem);
}
.s-block__margin {
  display: flex;
  align-items: center;
  gap: var(--s-3);
  flex-wrap: wrap;
}
.s-block__ref {
  color: var(--s-muted);
  font: 500 var(--s-text-xs) / 1 var(--s-font-mono);
}
.s-block__kind {
  color: var(--s-stone);
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
  margin-inline-end: auto;
  font: 610 var(--s-text-lg) / 1.4 var(--s-font-read);
  overflow-wrap: anywhere;
}
[data-kind="theory"] .s-block__kind,
[data-kind="link"] .s-block__kind {
  color: var(--s-leaf);
}
[data-kind="comparison"] .s-block__kind {
  color: var(--s-blue);
}
[data-kind="quiz"] .s-block__kind {
  color: var(--s-gold);
}
[data-kind="exercise"] .s-block__kind {
  color: var(--s-rose);
}
[data-kind="callout"] .s-block__kind {
  color: var(--s-amber);
}
[data-kind="video"] .s-block__kind {
  color: var(--s-plum);
}
.s-block__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  row-gap: var(--s-4);
  min-width: 0;
  overflow-wrap: anywhere;
}
@container s-main (max-width: 36rem) {
  .s-block {
    padding: var(--s-3) var(--s-4) var(--s-5);
  }
  .s-block__margin {
    gap: var(--s-2);
  }
}
.s-block__body :deep(.s-quiz) {
  padding: 0;
}
.s-block__body :deep(.s-exercise) {
  --_exercise-pad: 0;
  gap: var(--s-4);
}
</style>
