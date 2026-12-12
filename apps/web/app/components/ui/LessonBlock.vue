<script setup lang="ts">
import type { PublicBlock } from "@startodel/core";
import type { IconName } from "../../ui-types/icons";
import { blockIcon } from "../../ui-types/lesson";
const indexTag = useIndexTag();
const props = defineProps<{
  /** The Block's position in the Lesson, from 1. */
  index: number;
  /** Names the kind and picks the icon. Optional when both kind and icon are given. */
  block?: PublicBlock;
  /** Override the kind derived from the Block. */
  kind?: string;
  icon?: IconName;
  anchor?: string;
  /** Language of this Block's text. A fallback Block keeps the original language. */
  lang?: string;
}>();
const { t } = useI18n();
const designator = computed(() => indexTag("block", props.index));
const word = computed(() => {
  if (props.kind || !props.block) return props.kind ?? "";
  return props.block.type === "callout"
    ? t(`callout.${props.block.variant}`)
    : t(`block.${props.block.type}`);
});
const glyph = computed(() => props.icon ?? (props.block && blockIcon(props.block)));
</script>
<template>
  <section
    :id="anchor"
    :tabindex="anchor ? -1 : undefined"
    class="s-block"
    :data-kind="block?.type"
    :aria-label="`${designator}, ${word}`"
  >
    <div class="s-block__margin">
      <span aria-hidden="true" class="s-block__ref">{{ designator }}</span>
      <span aria-hidden="true" class="s-block__kind"
        ><UiIcon v-if="glyph" :name="glyph" :size="18" />{{ word }}</span
      >
      <slot name="feedback" />
    </div>
    <div class="s-block__body" :lang="lang">
      <UiCallout v-if="block?.type === 'callout'" :kind="block.variant" :show-kind="false">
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
  --_label: var(--s-leaf);
  background: var(--s-theory);
  scroll-margin-top: var(--s-block-offset, 5rem);
}
.s-block[data-kind="code"] {
  --_label: var(--s-blue);
  background: var(--s-code-bg);
}
.s-block[data-kind="comparison"] {
  --_label: var(--s-blue);
  background: var(--s-comparison);
}
.s-block[data-kind="quiz"] {
  --_label: var(--s-gold);
  background: var(--s-quiz);
}
.s-block[data-kind="exercise"] {
  --_label: var(--s-rose);
  background: var(--s-exercise);
}
.s-block[data-kind="callout"] {
  --_label: var(--s-amber);
  background: var(--s-note);
}
.s-block[data-kind="video"] {
  --_label: var(--s-plum);
  background: var(--s-video);
}
.s-block[data-kind="diagram"] {
  --_label: var(--s-stone);
  background: var(--s-diagram);
  box-shadow: inset 0 0 0 1px var(--s-divider);
}
.s-block[data-kind="link"] {
  --_label: var(--s-leaf);
  background: var(--s-link);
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
  color: var(--_label);
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
  margin-inline-end: auto;
  font: 610 var(--s-text-lg) / 1.4 var(--s-font-read);
  overflow-wrap: anywhere;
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
