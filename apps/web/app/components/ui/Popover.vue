<script setup lang="ts">
import {
  PopoverAnchor,
  PopoverArrow,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
} from "reka-ui";
/**
 * A small panel anchored to its trigger, for detail that would crowd the page.
 * Put the trigger in the trigger slot: it must be one focusable element.
 */
withDefaults(
  defineProps<{
    title?: string;
    /** A narrow, arrowless panel whose content supplies its own padding. */
    compact?: boolean;
    /** A reading-sized definition, with a separated surface and bounded body. */
    definition?: boolean;
    /** External focusable trigger in rendered Lesson prose. */
    reference?: HTMLElement;
    align?: "start" | "center" | "end";
    side?: "top" | "right" | "bottom" | "left";
  }>(),
  { align: "center", side: "bottom" },
);
const open = defineModel<boolean>("open", { default: false });
const layer = useLayer();
let returnTo: HTMLElement | undefined;
function restoreFocus(event: Event) {
  if (returnTo) {
    event.preventDefault();
    returnTo.focus();
    returnTo = undefined;
  }
}
</script>
<template>
  <PopoverRoot v-model:open="open">
    <PopoverAnchor v-if="reference" :reference="reference" hidden />
    <PopoverTrigger v-else as-child><slot name="trigger" /></PopoverTrigger>
    <PopoverPortal :to="layer">
      <PopoverContent
        class="s-popup s-popover"
        :class="{ 's-popover--compact': compact, 's-popover--definition': definition }"
        :aria-label="title"
        @escape-key-down="returnTo = reference"
        @close-auto-focus="restoreFocus"
        :align="align"
        :side="side"
        :side-offset="definition ? 10 : 8"
        :collision-padding="definition ? 12 : 8"
      >
        <div v-if="definition" class="s-popover__definition">
          <p v-if="title" class="s-popover__title">{{ title }}</p>
          <slot />
        </div>
        <template v-else>
          <p v-if="title" class="s-popover__title">{{ title }}</p>
          <slot />
        </template>
        <PopoverArrow v-if="!compact" class="s-popup__arrow" :width="12" :height="6" />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
