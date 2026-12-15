<script setup lang="ts">
import { displayedCode, type CodeNote } from "@startodel/core";
import type { CodeToken } from "../../utils/code-tokens";
const props = withDefaults(
  defineProps<{
    code: string;
    notes?: CodeNote[];
    hideNotes?: boolean;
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
const annotations = computed(() =>
  (props.hideNotes ? [] : (props.notes ?? [])).map((note, i) => ({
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
const source = computed(() =>
  annotated.value ? displayedCode(props.code) : props.code.replace(/\n$/, ""),
);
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
const selected = ref<string[]>([]);
const hovered = ref<string[]>();
const active = computed(() => hovered.value ?? selected.value);
function select(ids: string[]) {
  hovered.value = undefined;
  selected.value = ids;
}
function tokenStyle(token: CodeToken) {
  return { color: token.color, fontStyle: token.italic ? "italic" : undefined };
}
const viewport = useTemplateRef("viewport");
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
    </figcaption>
    <div
      class="s-code__viewport"
      :class="{
        'can-scroll-left': fadeLeft,
        'can-scroll-right': fadeRight,
        's-code__trace': annotated,
      }"
    >
      <pre
        ref="viewport"
        class="s-code__pre"
        :class="{ 's-code__pre--numbered': lineNumbers && !annotated }"
        tabindex="0"
        @scroll.passive="measureEdges"
      ><code ref="content"><template v-if="annotated"><span
          v-for="(row, i) in rows"
          :key="i"
          class="s-code__row"
          :class="{ 'is-active': row.ids.some(id => active.includes(id)) }"
          :aria-describedby="row.ids.join(' ') || undefined"
          @mouseenter="hovered = row.ids"
          @mouseleave="hovered = undefined"
          @click="select(row.ids)"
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
          @click.stop="select([note.id])"
        ><span class="s-code__marker">{{ note.number }}</span></button></span><span class="s-code__source"><template v-if="lines?.[i]"><span v-for="(token, j) in lines[i]" :key="j" :style="tokenStyle(token)">{{ token.content }}</span></template><template v-else>{{ row.text }}</template>{{ "\n" }}</span></span></template><template v-else-if="lines"><span v-for="(line, i) in lines" :key="i" class="s-code__line"><span v-for="(token, j) in line" :key="j" :style="tokenStyle(token)">{{ token.content }}</span>{{ "\n" }}</span></template><template v-else><span v-for="(line, i) in plain" :key="i" class="s-code__line">{{ line + "\n" }}</span></template></code></pre>
      <ol v-if="annotations.length" class="s-code__notes" role="list">
        <li
          v-for="note in annotations"
          :id="note.id"
          :key="note.id"
          :class="{ 'is-active': active.includes(note.id) }"
          @mouseenter="hovered = [note.id]"
          @mouseleave="hovered = undefined"
          @focusin="select([note.id])"
          @click="select([note.id])"
        >
          <button type="button" :aria-pressed="active.includes(note.id)">
            <span class="s-code__marker">{{ note.number }}</span>{{ note.label }}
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
  border-radius: var(--s-radius-md);
  background: var(--s-code-bg);
  overflow: hidden;
}
.s-code > figcaption {
  padding: 0 var(--s-2) 0 var(--s-3);
  border-bottom: 1px solid var(--s-line);
}
.s-code__viewport {
  position: relative;
}
.s-code__viewport.can-scroll-left::before,
.s-code__viewport.can-scroll-right::after {
  content: "";
  position: absolute;
  inset-block: 0;
  width: var(--s-8);
  pointer-events: none;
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
  display: block;
  width: max-content;
}
.s-code__pre {
  padding: var(--s-3) var(--s-4);
  overflow-x: auto;
  color: var(--s-ink);
  font: 400 0.875rem / 1.8 var(--s-font-mono);
  font-variant-ligatures: none;
  tab-size: 2;
  counter-reset: line;
}
.s-code__pre:focus-visible {
  outline-offset: -2px;
}
.s-code__pre--numbered {
  padding-left: 0;
}
.s-code__pre--numbered .s-code__line::before {
  counter-increment: line;
  content: counter(line);
  display: inline-block;
  width: 2.75rem;
  margin-right: var(--s-4);
  padding-right: var(--s-3);
  border-right: 1px solid var(--s-line);
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--s-stone);
  user-select: none;
}
.s-code:has(.s-code__trace) {
  container-type: inline-size;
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
  .s-code__trace .s-code__pre {
    font-size: var(--s-text-xs);
  }
}
.s-code__trace .s-code__pre code {
  width: auto;
}
.s-code__row {
  display: grid;
  grid-template-columns: var(--s-control-sm) auto minmax(0, 1fr);
  align-items: start;
  padding-right: var(--s-3);
}
.s-code__trace:not(:has(.s-code__notes)) .s-code__row {
  grid-template-columns: var(--s-3) auto minmax(0, 1fr);
}
.s-code__row::before {
  grid-area: 1 / 2;
  align-self: stretch;
  counter-increment: line;
  content: counter(line);
  min-width: 2ch;
  margin-right: var(--s-2);
  padding-right: var(--s-2);
  color: var(--s-stone);
  text-align: right;
  font-size: var(--s-text-xs);
  line-height: var(--s-control-sm);
  border-right: 1px solid var(--s-divider);
}
.s-code__row[aria-describedby] {
  cursor: pointer;
  box-shadow: inset 2px 0 var(--s-stone);
}
.s-code__source {
  grid-column: 3;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  padding-block: calc((var(--s-control-sm) - 1.8em) / 2);
}
.s-code__gutter {
  display: grid;
  user-select: none;
}
.s-code__trace button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--s-2);
  min-height: var(--s-control-sm);
  color: var(--s-stone);
  font: 520 var(--s-text-xs) / 1.5 var(--s-font-mono);
}
.s-code__notes button {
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
  min-width: 1.5rem;
  height: 1.5rem;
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
    grid-template-columns: minmax(0, 3fr) minmax(14rem, 2fr);
  }
  .s-code__notes {
    border-top: none;
    border-left: 1px solid var(--s-line);
  }
}
</style>
