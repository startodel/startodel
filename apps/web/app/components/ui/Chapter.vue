<script setup lang="ts">
/**
 * One chapter of a story page: a numbered kicker on a trace, one heading, one lead line and the
 * parts that prove it. Chapters stack into a page with a single rhythm. Odd chapters sit on the
 * board and even ones on the surface, unless `ground` says otherwise. The copper ground is for
 * the chapter that asks for the action.
 */
type ChapterHeader =
  | { continuation?: false; kicker: string; title: string }
  | { continuation: true; kicker?: never; title?: never };
const props = defineProps<
  ChapterHeader & {
    id?: string;
    /** The position in the story, shown as a two-digit designator. */
    index: number;
    heading?: "h1" | "h2";
    lead?: string;
    ground?: "bg" | "surface" | "copper";
  }
>();
const root = useTemplateRef<HTMLElement>("root");
const waiting = useEnter(root);
const tag = computed(() => String(props.index).padStart(2, "0"));
const tone = computed(() => props.ground ?? (props.index % 2 ? "bg" : "surface"));
</script>
<template>
  <section
    :id="id"
    ref="root"
    class="s-chapter"
    :class="['s-chapter--' + tone, { 'is-waiting': waiting }]"
  >
    <div class="s-page s-chapter__inner">
      <header v-if="!continuation" class="s-chapter__head">
        <p class="s-chapter__kicker">
          <span class="s-chapter__index">{{ tag }}</span>
          <span>{{ kicker }}</span>
          <span class="s-chapter__trace" aria-hidden="true" />
        </p>
        <component :is="heading ?? 'h2'" class="s-title s-chapter__title">{{ title }}</component>
        <p v-if="lead" class="s-chapter__lead">{{ lead }}</p>
      </header>
      <slot />
    </div>
  </section>
</template>
<style scoped>
.s-chapter {
  scroll-margin-top: 3.5rem;
  border-top: 1px solid var(--s-line);
  background: var(--s-bg);
}
.s-chapter--surface {
  background: var(--s-surface);
}
.s-chapter--copper {
  border-top-color: var(--s-copper-line);
  background: var(--s-copper-soft);
}
.s-chapter__inner {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: clamp(var(--s-6), 3.5cqi, var(--s-10));
  padding-block: clamp(var(--s-10), 5cqi, var(--s-16));
}
.s-chapter__head {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
}
.s-chapter__kicker {
  display: flex;
  align-items: center;
  gap: var(--s-3);
  min-height: 1.75rem;
  color: var(--s-ink);
  font: 600 var(--s-text-xs) / 1.2 var(--s-font-mono);
  font-stretch: 75%;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}
.s-chapter__index {
  color: var(--s-copper);
  font-variant-numeric: tabular-nums;
}
/* The trace runs from the kicker to a pad, like the one under a section heading. */
.s-chapter__trace {
  position: relative;
  flex: 1;
  height: 1px;
  min-width: var(--s-6);
  margin-right: 3px;
  background: var(--s-line-strong);
  clip-path: inset(-4px -4px -4px 0);
  transition: clip-path calc(var(--s-dur-3) * 2) var(--s-ease);
}
.s-chapter__trace::after {
  content: "";
  position: absolute;
  right: -3px;
  top: -3px;
  width: 7px;
  height: 7px;
  border: 1px solid var(--s-line-strong);
  border-radius: 50%;
  background: var(--s-bg);
}
.s-chapter--copper .s-chapter__trace {
  background: var(--s-copper-fill);
}
.s-chapter--copper .s-chapter__trace::after {
  border-color: var(--s-copper-fill);
  background: var(--s-copper-fill);
}
.s-chapter.is-waiting .s-chapter__trace {
  clip-path: inset(-4px 100% -4px 0);
}
.s-chapter__title {
  max-width: 32ch;
  font-size: clamp(1.75rem, 4cqi, 2.25rem);
  overflow-wrap: anywhere;
}
.s-chapter__lead {
  max-width: 60ch;
  color: var(--s-ink-2);
  font-size: var(--s-text-lg);
  text-wrap: pretty;
}
</style>
