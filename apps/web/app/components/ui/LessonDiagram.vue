<script setup lang="ts">
/**
 * A Lesson Block that frames a diagram. It does not draw one: the drawing arrives in the default
 * slot. The reader supplies an isolated Mermaid image.
 */
withDefaults(
  defineProps<{
    title: string;
    /** The text alternative. It is the visible caption and the accessible description. */
    description: string;
    state?: "ready" | "loading" | "failed";
    /** The narrowest the drawing gets before it scrolls sideways, as a CSS length. */
    minWidth?: string;
    /** A known drawing height keeps the caption in place while Mermaid loads. */
    stageHeight?: string;
  }>(),
  { state: "ready" },
);
const id = useId();
</script>
<template>
  <div class="s-diagram" :style="{ '--s-diagram-height': stageHeight }">
    <figure class="s-diagram__plate" :aria-labelledby="id + '-title'">
      <div class="s-diagram__bar">
        <strong :id="id + '-title'" class="s-diagram__title">{{ title }}</strong>
        <UiLessonExpand v-if="state === 'ready'" :title="title" :description="description">
          <UiPanZoom
            class="s-diagram__stage s-diagram__stage--expanded s-grid"
            :style="{ '--_min': minWidth }"
            :label="title"
          >
            <slot />
          </UiPanZoom>
        </UiLessonExpand>
      </div>
      <div
        v-if="state === 'ready'"
        class="s-diagram__stage s-grid"
        :style="{ '--_min': minWidth }"
        role="img"
        tabindex="0"
        :aria-labelledby="id + '-title'"
        :aria-describedby="id + '-text'"
      >
        <slot />
      </div>
      <div
        v-else-if="state === 'loading'"
        class="s-diagram__stage s-diagram__stage--loading s-grid"
        role="status"
        :aria-label="$t('lessonDiagram.loading')"
      >
        <template v-for="n in 3" :key="n"
          ><i v-if="n > 1" class="s-diagram__wire" /><i class="s-diagram__ghost"
        /></template>
      </div>
      <UiNotice v-else class="s-diagram__notice" tone="warning" :title="$t('lessonDiagram.failed')">
        {{ $t("lessonDiagram.failedPlain") }}
      </UiNotice>
      <figcaption :id="id + '-text'" class="s-diagram__caption">
        <slot name="caption">{{ description }}</slot>
      </figcaption>
    </figure>
  </div>
</template>
<style>
.s-root .s-diagram {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
  min-width: 0;
}
.s-root .s-diagram__plate {
  min-width: 0;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-md);
  background: var(--s-surface);
  overflow: hidden;
}
.s-root .s-diagram__bar,
.s-root .s-diagram__caption {
  padding-inline: var(--s-3) var(--s-2);
  overflow-wrap: anywhere;
}
.s-root .s-diagram__bar {
  display: flex;
  align-items: center;
  gap: var(--s-3);
  min-height: 2.25rem;
  border-bottom: 1px solid var(--s-line);
  background: var(--s-surface);
}
.s-root .s-diagram__title {
  flex: 1;
  min-width: 0;
  padding-block: var(--s-2);
  font-size: var(--s-text-sm);
  font-weight: 600;
  line-height: 1.3;
  color: var(--s-ink);
}
.s-root .s-diagram__stage {
  min-height: var(--s-diagram-height, auto);
  align-content: center;
  padding: var(--s-5);
  overflow-x: auto;
  background-color: var(--s-bg);
  color: var(--s-ink);
  scrollbar-width: thin;
  scrollbar-color: var(--s-line-strong) transparent;
}
.s-root .s-diagram__stage:focus-visible {
  outline-offset: -2px;
}
.s-root .s-diagram__stage > svg {
  min-width: var(--_min, 0);
  height: auto;
  margin-inline: auto;
  overflow: visible;
}
.s-root .s-modal--lg:has(.s-diagram__stage--expanded) {
  height: 52rem;
}
.s-root .s-modal__body:has(> .s-diagram__stage--expanded) {
  display: flex;
  flex: 1;
  flex-direction: column;
}
.s-root .s-diagram__stage--expanded {
  flex: 1;
  min-height: min(12rem, 35dvh);
  align-content: stretch;
  padding: var(--s-3);
  overflow: hidden;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-sm);
}
.s-root .s-diagram__stage--expanded [role="img"] svg {
  min-width: var(--_min, 0);
}
.s-root .s-diagram__stage--loading {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: var(--s-diagram-height, 11rem);
  overflow: hidden;
}
.s-root .s-diagram__ghost {
  flex: 0 1 7rem;
  min-width: 2.5rem;
  height: 2.75rem;
  border: 1px dashed var(--s-line-strong);
  border-radius: var(--s-radius-sm);
  background: var(--s-surface);
  animation: s-diagram-wait 1.4s ease-in-out infinite alternate;
}
.s-root .s-diagram__wire {
  flex: 0 1 3rem;
  min-width: 1rem;
  height: 1px;
  background: var(--s-line-strong);
}
@keyframes s-diagram-wait {
  to {
    opacity: 0.45;
  }
}
@media (prefers-reduced-motion: reduce) {
  .s-root .s-diagram__ghost {
    animation: none;
  }
}
.s-root .s-diagram__plate .s-diagram__notice {
  border-width: 0 0 0 3px;
  border-radius: 0;
}
.s-root .s-diagram__caption {
  padding-block: var(--s-3);
  border-top: 1px solid var(--s-line);
  font-size: var(--s-text-sm);
  line-height: 1.5;
  color: var(--s-ink-2);
  text-wrap: pretty;
}
</style>
