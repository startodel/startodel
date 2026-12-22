<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import type { IconName } from "../../ui-types/icons";
const props = withDefaults(
  defineProps<{
    variant?: "primary" | "secondary" | "ghost" | "danger";
    size?: "sm" | "md" | "lg";
    /** Use the reading face for actions that conclude a passage. */
    typography?: "control" | "reading";
    icon?: IconName;
    iconRight?: IconName;
    /** Accessible name for an icon-only button. */
    label?: string;
    to?: LinkTarget;
    /** Interface locale of the link. Public original links use it to leave the current prefix. */
    locale?: "en" | "ru";
    href?: string;
    target?: "_self" | "_blank";
    type?: "button" | "submit" | "reset";
    loading?: boolean;
    disabled?: boolean;
    block?: boolean;
  }>(),
  { variant: "secondary", size: "md", typography: "control", type: "button" },
);
const slots = useSlots();
const inactive = computed(() => props.disabled || props.loading);
const classes = computed(() => [
  "s-button",
  "s-button--" + props.variant,
  "s-button--" + props.size,
  {
    "s-button--icon": !slots.default,
    "s-button--reading": slots.default && props.typography === "reading",
    "s-button--block": props.block,
    "is-loading": props.loading,
  },
]);
</script>
<template>
  <NuxtLinkLocale
    v-if="(to || href) && !inactive"
    :class="classes"
    :to="to ?? href"
    :locale="locale"
    :external="!!href"
    :target="href ? (target ?? '_blank') : undefined"
    :rel="href ? 'noopener noreferrer' : undefined"
    :aria-label="label"
  >
    <UiIcon v-if="icon" :name="icon" /><span v-if="$slots.default" class="s-button__text"
      ><slot /></span
    ><UiIcon v-if="iconRight" :name="iconRight" />
  </NuxtLinkLocale>
  <button
    v-else
    :class="classes"
    :type="type"
    :disabled="disabled"
    :aria-disabled="loading || undefined"
    :aria-busy="loading || undefined"
    :aria-label="label"
    @click="loading && $event.preventDefault()"
  >
    <UiPending v-if="loading" class="s-button__pending" /><UiIcon
      v-else-if="icon"
      :name="icon"
    /><span v-if="$slots.default" class="s-button__text"><slot /></span
    ><UiIcon v-if="iconRight" :name="iconRight" />
  </button>
</template>
<style scoped>
.s-button {
  --_h: var(--s-control-md);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--s-2);
  min-height: var(--_h);
  padding: 0 var(--s-4);
  border: 1px solid var(--_line, transparent);
  border-radius: var(--s-radius-pill);
  background: var(--_bg, transparent);
  color: var(--_ink, var(--s-ink));
  font: 520 var(--s-text-sm) / 1.4 var(--s-font-mono);
  letter-spacing: -0.015em;
  max-width: 100%;
  white-space: normal;
  text-align: center;
  text-decoration: none;
  cursor: pointer;
  user-select: none;
  transition:
    background var(--s-dur-1) var(--s-ease),
    border-color var(--s-dur-1) var(--s-ease),
    color var(--s-dur-1) var(--s-ease),
    translate var(--s-dur-1) var(--s-ease),
    box-shadow var(--s-dur-1) var(--s-ease);
}
.s-button__text {
  text-wrap: balance;
  min-width: 0;
  overflow-wrap: anywhere;
}
.s-button--reading {
  font: 550 var(--s-text-md) / 1.4 var(--s-font-read);
  letter-spacing: normal;
}
.s-button--sm {
  --_h: var(--s-control-sm);
  padding: 0 var(--s-3);
  font-size: var(--s-text-xs);
  gap: 0.375rem;
}
.s-button--lg {
  --_h: var(--s-control-lg);
  padding: 0 var(--s-5);
}
.s-button--icon {
  width: var(--_h);
  padding: 0;
}
.s-button--block {
  display: flex;
  width: 100%;
}
.s-button--primary {
  --_bg: var(--s-copper);
  --_ink: var(--s-on-copper);
  box-shadow: var(--s-shadow-contact);
}
.s-button--primary:hover:not(:disabled, .is-loading) {
  --_bg: var(--s-copper-hover);
}
.s-button--secondary {
  --_bg: var(--s-raised);
  --_line: var(--s-line-strong);
}
.s-button--secondary[aria-pressed="true"]:enabled {
  --_bg: var(--s-selected);
  --_line: var(--s-stone);
  --_ink: var(--s-stone);
}
.s-button--secondary:hover:not(:disabled, .is-loading) {
  --_line: var(--s-ink);
}
.s-button--ghost {
  --_ink: var(--s-muted);
}
.s-button--ghost:hover:not(:disabled, .is-loading) {
  --_bg: var(--s-hover);
  --_ink: var(--s-ink);
}
.s-button--danger {
  --_bg: var(--s-raised);
  --_ink: var(--s-oxide);
  --_line: var(--s-oxide);
}
.s-button--danger:hover:not(:disabled, .is-loading) {
  --_bg: var(--s-error);
}
.s-button:active:not(:disabled, .is-loading) {
  translate: 0 1px;
  box-shadow: none;
}
.s-button:disabled {
  --_bg: var(--s-well);
  --_ink: var(--s-muted);
  --_line: var(--s-line);
  box-shadow: none;
  cursor: not-allowed;
  opacity: 1;
}
.s-button.is-loading {
  cursor: progress;
}
.s-button__pending {
  margin-inline: 0.125rem;
}
</style>
