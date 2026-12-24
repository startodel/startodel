<script setup lang="ts">
import type { BoardCardDraft } from "../../ui-types/board-workspace";
import type { IconName } from "../../ui-types/icons";

const props = defineProps<{
  card: BoardCardDraft;
  tools: readonly { value: BoardCardDraft["role"]; icon: IconName; label: string }[];
  locked: boolean;
  valid: boolean;
  autoSave: boolean;
  conflict: boolean;
  removable: boolean;
  dependency?: string;
}>();
const emit = defineEmits<{ save: []; cancel: []; remove: [] }>();
const editor = useTemplateRef("editor");
const label = useTemplateRef("label");
const explanation = useTemplateRef("explanation");
const confirming = ref(false);
const tool = computed(() => props.tools.find((t) => t.value === props.card.role)!);
onMounted(() => label.value?.focus({ preventScroll: true }));

function key(event: KeyboardEvent) {
  if (event.isComposing || props.locked) return;
  if (event.key === "Escape") {
    event.preventDefault();
    if (confirming.value) {
      confirming.value = false;
      label.value?.focus();
    } else emit("cancel");
  }
  if (event.key !== "Enter" || confirming.value || !(event.target instanceof HTMLTextAreaElement))
    return;
  if (event.ctrlKey || event.metaKey) {
    event.preventDefault();
    if (props.valid) emit("save");
    else if (!props.card.label.trim()) label.value?.focus();
    else explanation.value?.focus();
  } else if (event.target === label.value && !event.shiftKey) {
    event.preventDefault();
    explanation.value?.focus();
  }
}
function leave(event: FocusEvent) {
  if (
    !props.autoSave ||
    confirming.value ||
    editor.value?.contains(event.relatedTarget as Node | null)
  )
    return;
  // A blur inside the card, opening a native picker or switching tabs isn't a save gesture.
  if (!document.hasFocus()) return;
  if (props.valid) emit("save");
  else if (!props.card.id && !props.card.label.trim() && !props.card.explanation.trim())
    emit("cancel");
}
</script>
<template>
  <div
    ref="editor"
    class="s-card-editor nodrag nopan nowheel"
    @keydown.stop="key"
    @focusout="leave"
    @mousedown.self.prevent
    @pointerdown.stop
    @click.stop
    @dblclick.stop
  >
    <textarea
      ref="label"
      v-model="card.label"
      :aria-label="$t('boards.label')"
      :placeholder="$t('boards.label')"
      rows="1"
      maxlength="64"
      required
      :readonly="locked"
      enterkeyhint="next"
      class="s-card-editor__label"
    />
    <textarea
      ref="explanation"
      v-model="card.explanation"
      :aria-label="$t('boards.explanation')"
      :placeholder="$t('boards.explanation')"
      rows="2"
      maxlength="400"
      required
      :readonly="locked"
    />
    <div class="s-card-editor__actions" @mousedown.self.prevent>
      <template v-if="confirming && !conflict">
        <p>{{ $t("boards.confirmRemove", { label: card.label }) }}</p>
        <UiButton
          size="sm"
          variant="danger"
          :disabled="locked || !!dependency"
          @click="$emit('remove')"
          >{{ $t("boards.confirm") }}</UiButton
        >
        <UiButton size="sm" variant="ghost" :disabled="locked" @click="confirming = false">{{
          $t("common.cancel")
        }}</UiButton>
      </template>
      <template v-else>
        <label class="s-card-editor__kind" :title="tool.label">
          <UiIcon :name="tool.icon" />
          <UiIcon v-if="card.id" name="chevron-down" :size="12" />
          <select
            v-if="card.id"
            v-model="card.role"
            :aria-label="$t('boards.cardKind')"
            :disabled="locked || conflict"
          >
            <option v-for="type in tools" :key="type.value" :value="type.value">
              {{ type.label }}
            </option>
          </select>
          <span v-else>{{ tool.label }}</span>
        </label>
        <UiButton
          v-if="removable"
          size="sm"
          icon="trash"
          variant="ghost"
          :disabled="locked || conflict || !!dependency"
          :label="$t('boards.remove')"
          :title="
            dependency ? $t('boards.beforeRemoval', { label: dependency }) : $t('boards.remove')
          "
          @click="confirming = true"
        />
        <UiButton
          size="sm"
          icon="x"
          variant="ghost"
          :disabled="locked"
          :label="conflict ? $t('boards.discard') : $t('common.cancel')"
          :title="conflict ? $t('boards.discard') : $t('common.cancel')"
          @click="$emit('cancel')"
        />
        <UiButton
          size="sm"
          icon="check"
          variant="primary"
          :disabled="locked || !valid"
          :label="$t('common.save')"
          :title="$t('common.save')"
          aria-keyshortcuts="Control+Enter Meta+Enter"
          @click="$emit('save')"
        />
      </template>
    </div>
  </div>
</template>
<style scoped>
.s-card-editor {
  /* Vue Flow hides a new node until its first measurement. Its controls already have a
     fixed box and must be focusable during the initiating tap for the mobile keyboard. */
  visibility: visible;
  display: grid;
  width: 100%;
  height: 100%;
  grid-template-rows: 1fr 1.15fr;
  padding: 8px;
  cursor: text;
  user-select: text;
  touch-action: auto;
}
.s-card-editor textarea {
  width: 100%;
  min-width: 0;
  min-height: 0;
  height: 100%;
  padding: 3px 4px;
  resize: none;
  border: none;
  border-radius: var(--s-radius-xs);
  outline: none;
  background: transparent;
  color: var(--s-muted);
  font: 430 16px/1.3 var(--s-font-read);
  text-align: inherit;
  scrollbar-width: thin;
  overscroll-behavior: contain;
}
.s-card-editor textarea:focus {
  background: color-mix(in srgb, var(--s-stone) 6%, transparent);
}
.s-card-editor textarea::placeholder {
  color: var(--s-muted);
  opacity: 1;
}
.s-card-editor .s-card-editor__label {
  color: var(--s-ink);
  font: 620 19px/1.16 var(--s-font-read);
  letter-spacing: -0.02em;
}
.s-card-editor__actions {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  position: absolute;
  top: calc(100% + 14px);
  left: 50%;
  translate: -50% 0;
  width: max-content;
  max-width: 260px;
  padding: 3px;
  background: var(--s-raised);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-pill);
  box-shadow: var(--s-shadow-lift);
  cursor: default;
}
.s-card-editor__actions:has(p) {
  border-radius: var(--s-radius-md);
  padding: var(--s-2);
}
.s-card-editor__actions p {
  width: 100%;
  overflow-wrap: anywhere;
  font: 480 var(--s-text-sm)/1.4 var(--s-font-read);
}
.s-card-editor__kind {
  position: relative;
  display: flex;
  gap: var(--s-1);
  align-items: center;
  min-height: var(--s-control-sm);
  padding-inline: var(--s-2);
  color: var(--s-stone);
  font: 510 12px/1.4 var(--s-font-mono);
}
.s-card-editor__kind:focus-within {
  outline: 2px solid var(--s-stone);
  border-radius: var(--s-radius-pill);
}
.s-card-editor__kind select {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}
</style>
