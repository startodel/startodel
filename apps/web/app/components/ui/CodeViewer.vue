<script setup lang="ts">
import { displayedCode, type CodeNote } from "@startodel/core";
import type { CodeToken } from "../../utils/code-tokens";
const props = withDefaults(
  defineProps<{
    code: string;
    notes?: CodeNote[];
    hideNotes?: boolean;
    externalToggle?: boolean;
    language?: string;
    title?: string;
    lineNumbers?: boolean;
  }>(),
  { language: "text", lineNumbers: true },
);
const lines = shallowRef<CodeToken[][]>();
const { t } = useI18n();
const prefix = useId();
const annotated = computed(() => !!props.notes?.length);
const showNotes = ref(true);
const annotations = computed(() =>
  (props.hideNotes || !showNotes.value ? [] : (props.notes ?? [])).map((note, i) => ({
    id: `${prefix}-note-${i}`,
    number: i + 1,
    start: "line" in note ? note.line : note.from,
    end: "line" in note ? note.line : note.to,
    label:
      "line" in note
        ? t("run.line", { line: note.line })
        : t("run.lines", { from: note.from, to: note.to }),
    text: note.text,
  })),
);
const source = computed(() => displayedCode(props.code));
const plain = computed(() => source.value.split("\n"));
const rows = computed(() =>
  plain.value.map((text, i) => {
    const anchors = annotations.value.filter((note) => note.start <= i + 1 && note.end >= i + 1);
    return {
      text,
      markers: anchors.filter((note) => note.start === i + 1),
      ids: anchors.map((note) => note.id),
    };
  }),
);
// For a walkthrough with one note per line, the marker is the line number.
const numberedNotes = computed(
  () =>
    annotations.value.length === plain.value.length &&
    annotations.value.every((note) => note.start === note.number && note.end === note.number),
);
const selected = ref<string[]>([]);
const hovered = ref<string[]>();
const active = computed(() => {
  const first = annotations.value[0];
  return hovered.value ?? (selected.value.length || !first ? selected.value : [first.id]);
});
function select(ids: string[]) {
  hovered.value = undefined;
  selected.value = ids;
}
const viewport = useTemplateRef("viewport");
const rail = useTemplateRef("rail");
// Only move the pane containing the destination. Keep the start visible for long ranges.
function reveal(pane: HTMLElement, first: HTMLElement, last = first) {
  const edge = pane.getBoundingClientRect().top + pane.clientTop;
  const top = first.getBoundingClientRect().top - edge;
  const bottom = last.getBoundingClientRect().bottom - edge;
  if (top < 0 || bottom - top > pane.clientHeight) pane.scrollTop += top;
  else if (bottom > pane.clientHeight) pane.scrollTop += bottom - pane.clientHeight;
}
function followStacked(button: HTMLElement, first: HTMLElement, last = first) {
  const pre = viewport.value;
  const notes = rail.value;
  if (!pre || !notes || notes.getBoundingClientRect().top < pre.getBoundingClientRect().bottom)
    return;
  const body = pre.closest<HTMLElement>(".s-modal__body");
  if (!body) return;
  reveal(body, first, last);
  button.focus({ preventScroll: true });
}
function showNote(ids: string[]) {
  select(ids);
  if (!ids[0] || !rail.value || window.getSelection()?.toString()) return;
  const note = document.getElementById(ids[0]);
  if (!note) return;
  reveal(rail.value, note);
  const button = note.querySelector("button");
  if (button) followStacked(button, note);
}
function selectNote(note: (typeof annotations.value)[number], follow = false) {
  select([note.id]);
  const pre = viewport.value;
  if (!pre) return;
  const row = (line: number) => pre.querySelector<HTMLElement>(`[data-line="${line}"]`);
  const first = row(note.start);
  const last = row(note.end);
  if (!first || !last) return;
  reveal(pre, first, last);
  if (follow) {
    const marker = first.querySelector<HTMLElement>(`button[aria-describedby="${note.id}"]`);
    if (marker) followStacked(marker, first, last);
  }
}
watch(
  rail,
  (notes) => {
    const first = annotations.value[0];
    if (notes && first) selectNote(first);
  },
  { flush: "post" },
);
function tokenStyle(token: CodeToken) {
  return { color: token.color, fontStyle: token.italic ? "italic" : undefined };
}
const content = useTemplateRef("content");
const fadeLeft = ref(false);
const fadeRight = ref(false);
function measureEdges() {
  const el = viewport.value;
  if (!el) return;
  fadeLeft.value = el.scrollLeft > 1;
  fadeRight.value = el.scrollWidth - el.clientWidth - el.scrollLeft > 1;
}
onMounted(() => {
  const observer = new ResizeObserver(measureEdges);
  observer.observe(viewport.value!);
  observer.observe(content.value!);
  onBeforeUnmount(() => observer.disconnect());
});
onMounted(() =>
  watchEffect(async (onCleanup) => {
    const code = source.value;
    const { language } = props;
    lines.value = undefined;
    let current = true;
    onCleanup(() => (current = false));
    try {
      const { codeTokens } = await import("../../utils/code-tokens");
      const result = await codeTokens(code, language);
      if (current) lines.value = result;
    } catch {
      if (current) lines.value = undefined;
    }
  }),
);
</script>
<template>
  <figure class="s-code">
    <figcaption>
      <UiCodeBar :code="code" :language="language" :title="title" />
      <UiButton
        v-if="annotated && !hideNotes && !externalToggle"
        variant="ghost"
        size="sm"
        :icon-right="showNotes ? 'chevron-up' : 'chevron-down'"
        :aria-expanded="showNotes"
        :aria-controls="prefix"
        @click="showNotes = !showNotes"
        >{{ $t("run.notes") }}</UiButton
      >
    </figcaption>
    <div
      :id="prefix"
      class="s-code__viewport"
      :class="{
        'can-scroll-left': fadeLeft,
        'can-scroll-right': fadeRight,
        's-code__trace': annotated,
        's-code__walkthrough': numberedNotes,
      }"
    >
      <pre
        ref="viewport"
        class="s-code__pre"
        :class="{ 's-code__pre--numbered': lineNumbers && !annotated }"
        :style="{ '--_digits': Math.max(2, String(plain.length).length) + 'ch' }"
        tabindex="0"
        @scroll.passive="measureEdges"
      ><code ref="content"><template v-if="annotated"><span
          v-for="(row, i) in rows"
          :key="i"
          class="s-code__row"
          :data-line="i + 1"
          :class="{ 'is-active': row.ids.some(id => active.includes(id)) }"
          :aria-describedby="row.ids.join(' ') || undefined"
          @mouseenter="hovered = row.ids"
          @mouseleave="hovered = undefined"
          @click="showNote(row.ids)"
        ><span class="s-code__gutter"><button
          v-for="note in row.markers"
          :key="note.id"
          type="button"
          :aria-label="note.number + ' · ' + note.label"
          :aria-describedby="note.id"
          :aria-pressed="active.includes(note.id)"
          @mouseenter="hovered = [note.id]"
          @mouseleave="hovered = row.ids"
          @focus="select([note.id])"
          @click.stop="showNote([note.id])"
        ><span class="s-code__marker">{{ note.number }}</span></button></span><span class="s-code__source"><template v-if="lines?.[i]"><template
          v-for="(token, j) in lines[i]"
          :key="j"
        ><wbr v-if="j" /><span :style="tokenStyle(token)">{{ token.content }}</span></template></template><template v-else>{{ row.text }}</template>{{ "\n" }}</span></span></template><template v-else><span
          v-for="(line, i) in plain"
          :key="i"
          class="s-code__line"
          :data-line="lineNumbers ? i + 1 : undefined"
        ><template v-if="lines?.[i]"><span v-for="(token, j) in lines[i]" :key="j" :style="tokenStyle(token)">{{ token.content }}</span></template><template v-else>{{ line }}</template>{{ "\n" }}</span></template></code></pre>
      <ol v-if="annotations.length" ref="rail" class="s-code__notes" role="list">
        <li
          v-for="note in annotations"
          :id="note.id"
          :key="note.id"
          :class="{ 'is-active': active.includes(note.id) }"
          @mouseenter="hovered = [note.id]"
          @mouseleave="hovered = undefined"
          @focusin="selectNote(note)"
          @click="selectNote(note, true)"
        >
          <button type="button" :aria-pressed="active.includes(note.id)">
            <span class="s-code__marker">{{ note.number }}</span
            ><span :class="{ 's-sr': numberedNotes }">{{ note.label }}</span>
          </button>
          <UiProse :markdown="note.text" size="sm" />
        </li>
      </ol>
    </div>
  </figure>
</template>
<style scoped>
.s-code {
  min-width: 0;
  container-type: inline-size;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-sm);
  background: var(--s-code-bg);
  overflow: hidden;
}
.s-code > figcaption {
  display: flex;
  align-items: center;
  padding: 0 var(--s-2) 0 var(--s-3);
  background: var(--s-surface);
  border-bottom: 1px solid var(--s-line);
}
.s-code__viewport {
  position: relative;
}
.s-code__viewport.can-scroll-left::before,
.s-code__viewport.can-scroll-right::after {
  content: "";
  position: absolute;
  grid-area: 1 / 1 / 2 / 2;
  inset-block: 0;
  width: var(--s-8);
  pointer-events: none;
  z-index: 1;
}
.s-code__viewport.can-scroll-left::before {
  left: 0;
  background: linear-gradient(to right, var(--s-code-bg), transparent);
}
.s-code__viewport.can-scroll-right::after {
  right: 0;
  background: linear-gradient(to left, var(--s-code-bg), transparent);
}
.s-code__pre code {
  position: relative;
  display: block;
  width: max-content;
}
.s-code__pre {
  --_pitch: var(--s-6);
  --_gutter: max(2.75rem, var(--_digits) + var(--s-4));
  padding: var(--s-3);
  overflow-x: auto;
  color: var(--s-ink);
  font: 400 0.875rem / var(--_pitch) var(--s-font-mono);
  font-variant-ligatures: none;
  tab-size: 2;
}
.s-code__pre:focus-visible {
  outline-offset: -2px;
}
.s-code__pre--numbered {
  padding-left: 0;
}
/* Keep the number outside the text flow so tabs start at the source column. */
.s-code__pre--numbered code {
  padding-left: calc(var(--_gutter) + var(--s-3));
}
.s-code__pre--numbered .s-code__line::before,
.s-code__row::before {
  content: attr(data-line);
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--s-stone);
  padding-right: var(--s-2);
  border-right: 1px solid var(--s-divider);
  user-select: none;
}
.s-code__pre--numbered .s-code__line::before {
  position: absolute;
  left: 0;
  width: var(--_gutter);
}
.s-code__trace {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
}
.s-code__trace .s-code__pre {
  padding-inline: 0;
  font-size: var(--s-text-sm);
}
@container (max-width: 26rem) {
  .s-code__pre,
  .s-code__trace .s-code__pre {
    --_pitch: var(--s-5);
    --_gutter: calc(var(--_digits) + var(--s-4));
    font-size: var(--s-text-xs);
  }
}
.s-code__trace .s-code__pre code {
  width: auto;
}
.s-code__row {
  display: grid;
  grid-template-columns: 0 var(--_gutter) minmax(0, 1fr);
  align-items: start;
  padding-right: var(--s-3);
}
.s-code__trace:has(.s-code__notes) .s-code__row {
  grid-template-columns: var(--s-control-sm) calc(var(--_digits) + var(--s-2)) minmax(0, 1fr);
}
.s-code__trace.s-code__walkthrough .s-code__row {
  grid-template-columns: var(--s-control-sm) 0 minmax(0, 1fr);
}
.s-code__walkthrough .s-code__row::before {
  content: none;
}
.s-code__walkthrough .s-code__notes > li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: var(--s-1);
  min-height: var(--s-control-sm);
  padding-block: var(--s-2);
}
.s-code__walkthrough .s-code__notes button {
  margin-block: calc((var(--s-6) - var(--s-control-sm)) / 2);
}
.s-code__walkthrough .s-code__notes :deep(.s-prose.s-prose--sm) {
  font-size: var(--s-text-md);
}
.s-code__row::before {
  grid-area: 1 / 2;
  align-self: stretch;
}
.s-code__row[aria-describedby] {
  cursor: pointer;
  box-shadow: inset 2px 0 var(--s-stone);
}
.s-code__source {
  grid-column: 3;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin-left: var(--s-3);
}
.s-code__gutter {
  display: grid;
  gap: var(--s-1);
  user-select: none;
}
.s-code__trace button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--s-2);
  color: var(--s-stone);
  font: 520 var(--s-text-xs) / 1.5 var(--s-font-mono);
}
/* Only visible markers need a touch target. Align the first visual line with its marker. */
.s-code__gutter button {
  min-height: var(--s-6);
}
@media (pointer: coarse), (max-width: 26rem) {
  .s-code__gutter button {
    min-height: var(--s-control-sm);
  }
  .s-code__row:has(button)::before,
  .s-code__row:has(button) .s-code__source {
    padding-top: calc((var(--s-control-sm) - var(--_pitch)) / 2);
  }
}
.s-code__notes button {
  min-height: var(--s-control-sm);
  border-radius: var(--s-radius-xs);
  padding-inline: var(--s-2);
  margin-left: calc(-1 * var(--s-2));
}
.s-code__trace button:focus-visible {
  outline-offset: -2px;
}
.s-code__marker {
  display: inline-grid;
  place-items: center;
  min-width: var(--s-6);
  height: var(--s-6);
  border: 1px solid var(--s-stone);
  border-radius: var(--s-radius-pill);
}
.s-code__notes {
  min-width: 0;
  padding: var(--s-2);
  list-style: none;
  background: var(--s-surface);
  border-top: 1px solid var(--s-line);
}
.s-code__notes > li {
  cursor: pointer;
  padding: var(--s-1) var(--s-3) var(--s-3);
  border-radius: var(--s-radius-sm);
}
.s-code__trace .is-active {
  background: var(--s-selected);
  box-shadow: inset 4px 0 var(--s-copper);
}
.s-code__trace [aria-pressed="true"] .s-code__marker {
  background: var(--s-solid);
  color: var(--s-on-solid);
  border-color: var(--s-solid);
}
@container (min-width: 38rem) {
  .s-code__trace:has(.s-code__notes) {
    --_pane-height: var(--_walkthrough-height);
    grid-template-columns: minmax(0, 5fr) minmax(14rem, 3fr);
  }
  .s-code__notes {
    max-height: var(--_pane-height);
    overflow-y: auto;
    overscroll-behavior: contain;
    border-top: none;
    border-left: 1px solid var(--s-line);
  }
}
</style>
