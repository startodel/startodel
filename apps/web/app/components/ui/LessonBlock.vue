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
    :aria-label="`${designator}, ${word}`"
  >
    <div class="s-block__margin">
      <span aria-hidden="true" class="s-block__ref">{{ designator }}</span>
      <span aria-hidden="true" class="s-block__kind"
        ><UiIcon v-if="glyph" :name="glyph" :size="12" />{{ word }}</span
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
  grid-template-columns: var(--s-block-margin) minmax(0, 1fr);
  column-gap: var(--s-6);
  scroll-margin-top: var(--s-block-offset, 5rem);
}
.s-block__margin {
  position: sticky;
  top: calc(var(--s-sticky-top, 0px) + 4.5rem);
  align-self: start;
  display: grid;
  justify-items: end;
  gap: 0.375rem;
  padding-top: 0.5rem;
  font: 500 var(--s-text-2xs) / 1 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--s-ink-3);
}
.s-block__ref {
  color: var(--s-ink);
  font-weight: 600;
}
.s-block__kind {
  display: inline-flex;
  align-items: center;
  gap: 0.3125rem;
  white-space: nowrap;
}
.s-block__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  row-gap: var(--s-4);
  min-width: 0;
  overflow-wrap: anywhere;
  max-width: var(--s-read-measure);
}
@container s-main (max-width: 46rem) {
  .s-block {
    grid-template-columns: minmax(0, 1fr);
    row-gap: var(--s-2);
  }
  .s-block__margin {
    position: static;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-start;
    gap: var(--s-3);
    padding-top: 0;
  }
  .s-block__kind {
    margin-inline-end: auto;
  }
}
</style>
