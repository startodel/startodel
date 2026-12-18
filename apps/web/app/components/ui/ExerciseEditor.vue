<script setup lang="ts">
import { runtimeEntry } from "@startodel/core";
import type { Definition } from "../../editor/intelligence";
import type { EditorView } from "@codemirror/view";
const props = defineProps<{
  starter: string;
  savedAnswer?: string;
  readOnly?: boolean;
  hideReset?: boolean;
  preserveSelection?: boolean;
  language: string;
  /** Only Exercise drafts persist. A Code Block supplies an in-memory copy. */
  lessonId?: string;
  blockId?: string;
  label?: string;
  path?: string;
  files?: Record<string, string>;
  destination?: Definition;
}>();
const emit = defineEmits<{
  change: [answer: string];
  open: [target: Definition];
  positioned: [];
}>();
const { t } = useI18n();
const host = useTemplateRef("host");
const ready = ref(false);
const modified = ref(false);
const key =
  props.lessonId && props.blockId
    ? "startodel:exercise:" + props.lessonId + ":" + props.blockId
    : undefined;
let view: EditorView | undefined;

onMounted(async () => {
  const { editorLanguage, mountEditor } = await import("../../utils/exercise-editor");
  const path = props.path ?? runtimeEntry(props.language)?.path;
  const script = path && /\.[cm]?[jt]s$/.test(path);
  const language = await editorLanguage(
    script ? (path.endsWith("ts") ? "typescript" : "javascript") : props.language,
  );
  const support = script
    ? await import("../../editor/intelligence").catch(() => undefined)
    : undefined;
  if (!host.value) return;
  let initial = props.savedAnswer ?? props.starter;
  try {
    if (key && props.savedAnswer === undefined) initial = localStorage.getItem(key) ?? initial;
  } catch {
    // Storage may be unavailable in a private browsing session.
  }
  emit("change", initial);
  modified.value = initial !== props.starter;
  view = mountEditor(
    host.value,
    initial,
    [
      language,
      support && path
        ? support.intelligence(
            path,
            { ...props.files, [path]: initial },
            t("lesson.definition"),
            (target) => emit("open", target),
          )
        : [],
    ],
    props.label ?? t("lesson.editor"),
    t("lesson.editorKeys"),
    (doc) => {
      emit("change", doc);
      modified.value = doc !== props.starter;
      if (!key) return;
      try {
        if (modified.value) localStorage.setItem(key, doc);
        else localStorage.removeItem(key);
      } catch {
        // Editing still works in memory.
      }
    },
    props.readOnly,
  );
  ready.value = true;
  if (props.destination && props.destination.path === path) {
    view.dispatch({ selection: { anchor: props.destination.position }, scrollIntoView: true });
    view.focus();
    emit("positioned");
  }
});
// Removing a cached Step from the document also removes the browser's
// selection. Keep its document offsets until the user tabs back into the
// editor. A pointer press deliberately chooses a new position instead.
const caret = shallowRef<EditorView["state"]["selection"]>();
function rememberCaret(event: FocusEvent) {
  if (view && event.target === view.contentDOM && props.preserveSelection)
    caret.value = view.state.selection;
}
function resumeEditor(event: FocusEvent) {
  if (!view || !caret.value || event.target !== view.contentDOM) return;
  const selection = caret.value;
  caret.value = undefined;
  view.dispatch({ selection });
  const anchor = view.domAtPos(selection.main.anchor);
  const head = view.domAtPos(selection.main.head);
  document.getSelection()?.setBaseAndExtent(anchor.node, anchor.offset, head.node, head.offset);
}
onBeforeUnmount(() => view?.destroy());
function reset() {
  if (!view) return;
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: props.starter } });
  view.focus();
}
</script>
<template>
  <div class="s-editor">
    <div class="s-editor__bar">
      <slot>
        <UiBadge variant="outline" icon="code">{{
          language === "text" ? $t("lesson.plainText") : language
        }}</UiBadge>
      </slot>
      <UiButton
        v-if="!readOnly && !hideReset"
        size="sm"
        variant="ghost"
        :disabled="!modified"
        @click="reset"
        >{{ $t("lesson.reset") }}</UiButton
      >
    </div>
    <pre v-if="!ready" class="s-editor__fallback">{{ savedAnswer ?? starter }}</pre>
    <div
      ref="host"
      @pointerdown.capture="caret = undefined"
      @focusin="resumeEditor"
      @focusout="rememberCaret"
    />
  </div>
</template>
<style scoped>
.s-editor {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--s-line-strong);
  border-radius: var(--s-radius-sm);
  color: var(--s-ink);
  background: var(--s-code-bg);
}
.s-editor:has(.cm-focused) {
  outline: 2px solid var(--s-stone);
  outline-offset: 3px;
}
.s-editor__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s-2);
  padding: var(--s-1) var(--s-3);
  border-bottom: 1px solid var(--s-line);
  background: var(--s-surface);
}
.s-editor__fallback,
.s-editor :deep(.cm-scroller) {
  font: 400 var(--s-field-text-sm) / 1.65 var(--s-font-mono);
  tab-size: 2;
}
.s-editor__fallback,
.s-editor :deep(.cm-content) {
  min-height: 6.5rem;
}
.s-editor__fallback {
  padding: var(--s-3);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.s-editor :deep(.cm-editor.cm-focused) {
  outline: none;
}
.s-editor :deep(.cm-content) {
  padding: var(--s-3) 0;
  caret-color: var(--s-ink);
}
.s-editor :deep(.cm-line) {
  padding: 0 var(--s-3);
}
.s-editor :deep(.cm-editor .cm-gutters) {
  border-right: 1px solid var(--s-line);
  background: var(--s-surface);
  color: var(--s-muted);
}
.s-editor :deep(.cm-lineNumbers .cm-gutterElement) {
  padding: 0 var(--s-2);
}
.s-editor :deep(.cm-content ::selection) {
  background: var(--s-solid);
  color: var(--s-on-solid);
}
</style>
