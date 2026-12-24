<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import {
  DropdownMenuContent,
  type DropdownMenuContentProps,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "reka-ui";
import type { UiLocale } from "../../../shared/locale";
import type { IconName } from "../../ui-types/icons";
export interface MenuItem {
  id: string;
  label: string;
  icon?: IconName;
  /** Navigate instead of emitting select. The link keeps the interface language. */
  to?: LinkTarget;
  /** Link to the page in this language instead. */
  locale?: UiLocale;
  /** Open another site in a new tab. The item is marked as leaving and still emits select. */
  href?: string;
  danger?: boolean;
  disabled?: boolean;
  /** Draw a rule above this item. */
  separated?: boolean;
  hint?: string;
}
/**
 * A menu of actions that opens from a trigger. Put the trigger in the default slot: it must be
 * one focusable element, usually a UiButton.
 */
withDefaults(
  defineProps<{
    items: MenuItem[];
    /** Optionally anchor at a point on the canvas while keeping the original trigger. */
    reference?: DropdownMenuContentProps["reference"];
    /** A small heading at the top of the menu. */
    label?: string;
    align?: "start" | "center" | "end";
    side?: "top" | "right" | "bottom" | "left";
  }>(),
  { align: "end", side: "bottom" },
);
defineEmits<{ select: [id: string]; closeAutoFocus: [event: Event] }>();
/** Whether the menu is open. Bind it to open the menu from code, e.g. after an action fails. */
const open = defineModel<boolean>("open", { default: false });
const layer = useLayer();
</script>
<template>
  <DropdownMenuRoot v-model:open="open">
    <DropdownMenuTrigger as-child><slot /></DropdownMenuTrigger>
    <DropdownMenuPortal :to="layer">
      <DropdownMenuContent
        class="s-popup s-menu"
        @close-auto-focus="$emit('closeAutoFocus', $event)"
        :reference="reference"
        :align="align"
        :side="side"
        :side-offset="6"
        :collision-padding="8"
      >
        <DropdownMenuLabel v-if="label" class="s-popup__label">{{ label }}</DropdownMenuLabel>
        <template v-for="item in items" :key="item.id">
          <DropdownMenuSeparator v-if="item.separated" class="s-popup__separator" />
          <DropdownMenuItem
            class="s-option s-menu__item"
            :class="{ 's-option--danger': item.danger }"
            :disabled="item.disabled"
            :as-child="!!(item.to || item.href)"
            @select="$emit('select', item.id)"
          >
            <NuxtLinkLocale
              v-if="item.to || item.href"
              :to="item.to ?? item.href"
              :locale="item.locale"
              :external="!!item.href"
              :target="item.href ? '_blank' : undefined"
              :rel="item.href ? 'noopener noreferrer' : undefined"
              class="s-option s-menu__item"
            >
              <UiIcon v-if="item.icon" :name="item.icon" :size="14" class="s-option__icon" />
              <span>{{ item.label }}</span>
              <span v-if="item.hint" class="s-menu__hint">{{ item.hint }}</span>
              <span v-if="item.href" class="s-menu__hint s-menu__leaves">
                <UiIcon name="external" :size="12" :label="$t('ui.newTab')" />
              </span>
            </NuxtLinkLocale>
            <template v-else>
              <UiIcon v-if="item.icon" :name="item.icon" :size="14" class="s-option__icon" />
              <span>{{ item.label }}</span>
              <span v-if="item.hint" class="s-menu__hint">{{ item.hint }}</span>
            </template>
          </DropdownMenuItem>
        </template>
        <slot name="extra" />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
<style>
.s-root .s-menu {
  min-width: 11rem;
  max-height: min(60dvh, var(--reka-dropdown-menu-content-available-height));
  overflow-wrap: anywhere;
  max-width: min(18rem, calc(100vw - var(--s-4)));
}
/* An item is also a shared .s-option, so the menu names itself first to out-rank that rule. */
.s-root .s-menu .s-menu__item {
  padding-right: var(--s-3);
  text-decoration: none;
}
/* A touch screen gets a taller row, as it gets a taller text field. */
@media (pointer: coarse) {
  .s-root .s-menu .s-menu__item {
    min-height: var(--s-control-lg);
  }
}
.s-root .s-menu__hint {
  margin-left: auto;
  padding-left: var(--s-4);
  font: 500 var(--s-text-xs) / 1 var(--s-font-mono);
  color: var(--s-muted);
}
.s-root .s-menu__leaves {
  display: inline-flex;
}
.s-root .s-option[data-highlighted] .s-menu__hint {
  color: inherit;
  opacity: 0.7;
}
</style>
