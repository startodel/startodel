<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
  DialogTrigger,
} from "reka-ui";
/**
 * A dialog. It traps focus, closes on Escape and returns focus to the control that opened it.
 * Supply a trigger slot to let the dialog manage its opener.
 */
const props = withDefaults(
  defineProps<{
    title: string;
    /** One sentence under the title. Screen readers announce it when the dialog opens. */
    description?: string;
    /** A side panel fills the phone. A nav panel shares the first row with its close button. */
    size?: "sm" | "md" | "lg" | "fullscreen" | "side" | "nav" | "code";
    /** Give annotated code the large dialog width while retaining the code sheet on phones. */
    wideCode?: boolean;
    /** Render the panel in the page flow. For documentation only. */
    inline?: boolean;
  }>(),
  { size: "md" },
);
const open = defineModel<boolean>("open", { default: false });
const panelClass = computed(() => ["s-modal--" + props.size, { "s-modal--wide": props.wideCode }]);
const layer = useLayer();
// Mobile keyboards can shrink and pan the visual viewport without changing 100dvh.
const codeViewport = shallowRef<Record<string, string>>();
watchEffect((cleanup) => {
  if (!import.meta.client || props.size !== "code" || !open.value) return;
  const view = window.visualViewport;
  if (!view) return;
  function measure() {
    codeViewport.value =
      view && view.scale === 1
        ? { "--_visible": view.height + "px", "--_offset": view.offsetTop + "px" }
        : undefined;
  }
  function resize() {
    measure();
    const field = document.activeElement;
    if (!(field instanceof HTMLTextAreaElement) || !field.closest(".s-modal--code")) return;
    nextTick(() => {
      if (field === document.activeElement) field.scrollIntoView({ block: "nearest" });
    });
  }
  measure();
  view.addEventListener("resize", resize);
  view.addEventListener("scroll", measure);
  cleanup(() => {
    view.removeEventListener("resize", resize);
    view.removeEventListener("scroll", measure);
  });
});
</script>
<template>
  <div
    v-if="inline"
    class="s-modal s-modal--inline"
    :class="panelClass"
    role="group"
    :aria-label="title"
  >
    <header class="s-modal__header">
      <h2 class="s-modal__title">{{ title }}</h2>
      <span class="s-modal__close" aria-hidden="true"><UiIcon name="x" /></span>
    </header>
    <div class="s-modal__body">
      <p v-if="description" class="s-modal__description">{{ description }}</p>
      <slot />
    </div>
    <footer v-if="$slots.footer" class="s-modal__footer"><slot name="footer" /></footer>
  </div>
  <DialogRoot v-else v-model:open="open">
    <DialogTrigger v-if="$slots.trigger" as-child><slot name="trigger" /></DialogTrigger>
    <DialogPortal :to="layer">
      <DialogOverlay class="s-modal__scrim" :class="{ 's-modal__scrim--code': size === 'code' }" />
      <DialogContent
        class="s-modal"
        :class="panelClass"
        :style="codeViewport"
        :aria-describedby="description ? undefined : ''"
      >
        <header class="s-modal__header">
          <DialogTitle class="s-modal__title" :class="{ 's-sr': size === 'nav' }"
            ><slot name="title">{{ title }}</slot></DialogTitle
          >
          <DialogClose class="s-modal__close" :aria-label="$t('ui.close')"
            ><UiIcon name="x"
          /></DialogClose>
        </header>
        <div class="s-modal__body" :tabindex="size === 'side' || size === 'code' ? 0 : undefined">
          <DialogDescription v-if="description" class="s-modal__description">{{
            description
          }}</DialogDescription>
          <slot />
        </div>
        <footer v-if="$slots.footer" class="s-modal__footer"><slot name="footer" /></footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
<style>
.s-root .s-modal__scrim {
  position: fixed;
  inset: 0;
  background: var(--s-scrim);
}
.s-root .s-modal__scrim[data-state="open"] {
  animation: s-fade-in var(--s-dur-2) var(--s-ease);
}
.s-root .s-modal {
  --_w: 32rem;
  position: fixed;
  top: 50%;
  left: 50%;
  display: flex;
  flex-direction: column;
  width: min(var(--_w), calc(100vw - var(--s-8)));
  max-height: calc(100dvh - var(--s-8));
  border: 1px solid transparent;
  border-radius: var(--s-radius-lg);
  background: var(--s-raised);
  color: var(--s-ink);
  box-shadow: var(--s-shadow-float);
  overflow: hidden;
  translate: -50% -50%;
}
.s-root .s-modal[data-state="open"] {
  animation: s-modal-in var(--s-dur-3) var(--s-ease);
}
.s-root .s-modal--sm,
.s-root .s-modal--nav {
  --_w: 24rem;
}
.s-root .s-modal--nav {
  top: var(--s-4);
  translate: -50% 0;
}
.s-root .s-modal--nav[data-state="open"] {
  animation-name: s-fade-in;
}
.s-root .s-modal--nav .s-modal__header {
  position: absolute;
  top: calc(var(--s-4) + 3px);
  right: var(--s-4);
  padding: 0;
  border: 0;
}
.s-root .s-modal--nav .s-modal__body {
  padding: 0;
  grid-template-columns: minmax(0, 1fr);
}
.s-root .s-modal--lg,
.s-root .s-modal--code.s-modal--wide {
  --_w: 72rem;
}
.s-root .s-modal--fullscreen,
.s-root .s-modal--side {
  width: 100%;
  height: 100dvh;
  max-height: 100dvh;
  border: 0;
  border-radius: 0;
}
.s-root .s-modal--side {
  inset: 0 0 0 auto;
  translate: none;
  max-width: 66rem;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
    env(safe-area-inset-left);
}
.s-root .s-modal--side[data-state="open"] {
  animation-name: s-fade-in;
}
.s-root .s-modal--side .s-modal__header {
  max-height: 28dvh;
  overflow-y: auto;
  flex: none;
}
.s-root .s-modal--side .s-modal__close {
  flex: none;
}
.s-root .s-modal--side .s-modal__body {
  flex: 1;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  overscroll-behavior: contain;
  outline-offset: -3px;
}
.s-root .s-modal--inline {
  position: static;
  width: min(var(--_w), 100%);
  translate: none;
}
@keyframes s-modal-in {
  from {
    opacity: 0;
    translate: -50% calc(-50% + var(--s-3));
  }
}
@keyframes s-fade-in {
  from {
    opacity: 0;
  }
}
.s-root .s-modal__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-4);
  padding: var(--s-4) var(--s-4) var(--s-4) var(--s-5);
  border-bottom: 1px solid var(--s-line);
}
.s-root .s-modal__title,
.s-root .s-modal__description {
  overflow-wrap: anywhere;
}
.s-root .s-modal__title {
  font-size: var(--s-text-lg);
  font-weight: 600;
}
.s-root .s-modal__close {
  display: grid;
  place-items: center;
  width: var(--s-control-sm);
  height: var(--s-control-sm);
  border-radius: var(--s-radius-sm);
  color: var(--s-muted);
}
.s-root button.s-modal__close:hover {
  background: var(--s-hover);
  color: var(--s-ink);
}
.s-root .s-modal__body {
  display: grid;
  gap: var(--s-4);
  padding: var(--s-5);
  overflow-y: auto;
  color: var(--s-muted);
}
.s-root .s-modal__description {
  color: var(--s-muted);
}
.s-root .s-modal__footer {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--s-2);
  padding: var(--s-3) var(--s-5);
  border-top: 1px solid var(--s-line);
  background: var(--s-surface);
}
.s-root .s-modal__scrim--code {
  backdrop-filter: blur(1px);
}
.s-root .s-modal--code {
  --_w: 41rem;
  --_height: var(--_visible, 100dvh);
  top: calc(var(--_offset, 0px) + var(--_height) / 2);
  max-height: calc(var(--_height) - var(--s-12));
  border: 0;
}
.s-root .s-modal--code .s-modal__header {
  flex: none;
  padding: var(--s-4) var(--s-5) var(--s-2) var(--s-6);
  border: 0;
}
.s-root .s-modal--code .s-modal__close {
  flex: none;
}
.s-root .s-modal--code .s-modal__title {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  color: var(--s-stone);
  font: 610 var(--s-text-lg) / 1.4 var(--s-font-read);
}
.s-root .s-modal--code .s-modal__body {
  grid-template-columns: minmax(0, 1fr);
  padding: 0 var(--s-6) var(--s-6);
  overscroll-behavior: contain;
  outline-offset: -3px;
  color: var(--s-ink);
}
.s-root .s-modal--code .s-modal__description {
  font: 560 var(--s-text-xl) / 1.45 var(--s-font-read);
  letter-spacing: -0.012em;
  text-wrap: balance;
  color: var(--s-ink);
}
@media (max-width: 42rem) {
  .s-root .s-modal--code {
    width: 100%;
    top: calc(var(--_offset, 0px) + var(--_height));
    translate: -50% -100%;
    max-height: calc(var(--_height) - var(--s-3) - env(safe-area-inset-top));
    border-radius: var(--s-radius-lg) var(--s-radius-lg) 0 0;
    padding-inline: env(safe-area-inset-left) env(safe-area-inset-right);
  }
  .s-root .s-modal--code[data-state="open"] {
    animation-name: s-fade-in;
  }
  .s-root .s-modal--code .s-modal__header {
    padding: var(--s-2) var(--s-3) var(--s-2) var(--s-4);
  }
  .s-root .s-modal--code .s-modal__body {
    padding: 0 var(--s-4) calc(var(--s-5) + env(safe-area-inset-bottom));
  }
  .s-root .s-modal--code .s-modal__description {
    font-size: var(--s-text-lg);
    text-wrap: pretty;
  }
}
</style>
