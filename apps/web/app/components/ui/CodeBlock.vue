<script setup lang="ts">
import type { Definition } from "../../editor/intelligence";
import type { TermProse } from "../../utils/markdown";
import {
  type CodeBlockMode,
  type CodeNote,
  hasCodeNotes,
  MAX_CODE_FILE_LENGTH,
  MAX_CODE_GROUP_LENGTH,
  MAX_PREDICTION_LENGTH,
} from "@startodel/core";
import type { LessonOutput, LessonRunner } from "../../composables/useLessonRunner";
import { trackReturnTo } from "../../../shared/return-to";

const props = withDefaults(
  defineProps<{
    blockId?: string;
    code?: string;
    language?: string;
    title?: string;
    lineNumbers?: boolean;
    lead?: string;
    mode?: CodeBlockMode;
    prediction?: string;
    termProse?: TermProse;
    notes?: CodeNote[];
    files?: { path: string; code: string; notes?: CodeNote[] }[];
    entry?: string;
    runnable?: boolean;
    runner?: LessonRunner;
  }>(),
  { language: "text", lineNumbers: true },
);
const { t } = useI18n();
const route = useRoute();
const signInTo = computed(() => {
  const returnTo = trackReturnTo(route.path);
  return returnTo ? { path: "/signin", query: { returnTo } } : "/signin";
});
const open = ref(false);
const trigger = useTemplateRef("trigger");
watch(
  open,
  (visible) => {
    if (!visible) trigger.value?.$el.focus({ preventScroll: true });
  },
  { flush: "post" },
);
function onEditorEscape(event: KeyboardEvent) {
  // CodeMirror consumes Escape even while completions are pending. Only an open list needs it.
  if (event.isComposing || !(event.target instanceof HTMLElement)) return;
  if (event.target.matches(".cm-content:not([aria-controls])")) {
    event.preventDefault();
    open.value = false;
  }
}
const canRun = computed(() => props.runnable && typeof props.runner === "function");
const effectiveMode = computed(() => effectiveCodeMode(props));
const editable = computed(() => canRun.value && effectiveMode.value === "edit-code");
const prompt = computed(() => effectiveMode.value === "predict-output" && props.prediction);
const answer = ref("");
const stdin = ref("");
const revealed = ref(false);
const predicting = computed(() => canRun.value && !!prompt.value && !revealed.value);
const needsAnswer = computed(() => predicting.value && !answer.value.trim());
const status = useTemplateRef("status");
const tabs = computed(() =>
  props.files?.map(({ path }, index) => ({
    id: String(index),
    label: path === props.entry ? t("run.entry", { path }) : path,
  })),
);
const entryIndex = computed(() => props.files?.findIndex((file) => file.path === props.entry) ?? 0);
const preview = computed(() => props.files?.[entryIndex.value] ?? props);
const active = ref(String(entryIndex.value));
const editing = ref(false);
const fileIndex = computed(() => Number(active.value));
const current = computed(() => props.files?.[fileIndex.value] ?? props);
const annotated = computed(() => !!current.value.notes?.length);
const initial = () => props.files?.map((file) => file.code) ?? [props.code ?? ""];
const copies = ref(initial());
const sources = computed(
  () =>
    props.files && Object.fromEntries(props.files.map(({ path }, i) => [path, copies.value[i]!])),
);
const destination = ref<Definition>();
function openFile(target: Definition) {
  const index = props.files?.findIndex((file) => file.path === target.path);
  if (index === undefined || index < 0) return;
  destination.value = target;
  active.value = String(index);
  if (props.files?.[index]?.notes?.length) editing.value = true;
}
const version = ref(0);
const changed = computed(() => initial().some((code, i) => copies.value[i] !== code));
const tooLong = computed(
  () =>
    copies.value.some((code) => code.length > MAX_CODE_FILE_LENGTH) ||
    copies.value.reduce((sum, code) => sum + code.length, 0) > MAX_CODE_GROUP_LENGTH,
);
const pending = ref(false);
const result = shallowRef<LessonOutput>();
const failure = ref<string>();
function resetAll() {
  destination.value = undefined;
  copies.value = initial();
  version.value++;
}
watch(
  () => [
    props.language,
    props.runnable,
    props.mode,
    props.prediction,
    props.entry,
    props.code,
    ...(props.files?.flatMap(({ path, code }) => [path, code]) ?? []),
  ],
  (next, previous) => {
    if (next.length === previous.length && next.every((value, i) => value === previous[i])) return;
    active.value = String(entryIndex.value);
    editing.value = false;
    answer.value = "";
    stdin.value = "";
    revealed.value = false;
    resetAll();
    result.value = undefined;
    failure.value = undefined;
  },
);
async function run(skip = false) {
  if (typeof props.runner !== "function" || pending.value || tooLong.value) return;
  if (!skip && needsAnswer.value) return;
  const runButton = document.activeElement;
  const submitted = version.value;
  pending.value = true;
  result.value = undefined;
  failure.value = undefined;
  const input = sources.value ? { files: sources.value } : { code: copies.value[0]! };
  try {
    const response = await props.runner(props.blockId!, {
      ...input,
      stdin: stdin.value || undefined,
    });
    if (submitted !== version.value) return;
    if (skip) answer.value = "";
    revealed.value = true;
    if (typeof response === "string") failure.value = response;
    else result.value = response;
    if (document.activeElement !== runButton) return;
    await nextTick();
    const output = status.value;
    const body = output?.closest<HTMLElement>(".s-modal__body");
    if (!output || !body) return;
    // Only the drawer should scroll, even when the output is nested below other controls.
    body.scrollTop += output.getBoundingClientRect().top - body.getBoundingClientRect().top;
    if (prompt.value) output.focus({ preventScroll: true });
  } finally {
    pending.value = false;
  }
}
</script>
<template>
  <div class="s-program">
    <strong v-if="files && title" class="s-program__title">{{ title }}</strong>
    <div class="s-program__intro">
      <p v-if="prompt" class="s-read">{{ prompt }}</p>
      <UiProse v-else-if="lead" :markdown="lead" :term-prose="termProse" size="sm" />
      <UiButton
        ref="trigger"
        size="sm"
        icon-right="arrow-right"
        aria-haspopup="dialog"
        @click="open = true"
        >{{ canRun ? $t("run.tryIt") : $t("run.inspect") }}</UiButton
      >
    </div>
    <UiCodeViewer
      class="s-program__preview"
      :code="preview.code!"
      :language="language"
      :title="entry ?? title"
      :line-numbers="lineNumbers"
      :notes="preview.notes"
      hide-notes
    />
    <UiModal
      v-model:open="open"
      size="side"
      :title="title || entry || $t('block.code')"
      :description="prompt || undefined"
    >
      <div class="s-program__workspace" @keydown.esc.capture="onEditorEscape">
        <UiProse v-if="lead && !predicting" :markdown="lead" size="sm" />
        <UiTabs v-if="files && tabs" v-model="active" :tabs="tabs" :label="$t('run.files')">
          <template v-for="(file, i) in files" :key="i" #[String(i)]>
            <UiExerciseEditor
              v-if="editable && !file.notes?.length"
              :key="version"
              :starter="file.code"
              :saved-answer="copies[i]"
              :language="language"
              :path="file.path"
              :files="sources"
              :destination="destination"
              @open="openFile"
              @positioned="destination = undefined"
              :label="file.path"
              @change="copies[i] = $event"
            >
              <UiCodeBar :code="copies[i]!" :language="language" />
            </UiExerciseEditor>
            <UiCodeViewer
              v-else
              :code="file.code"
              :notes="file.notes"
              :hide-notes="predicting"
              :language="language"
            />
          </template>
        </UiTabs>
        <UiCodeViewer
          v-else-if="!editable || annotated"
          :notes="notes"
          :hide-notes="predicting"
          :code="code!"
          :language="language"
          :title="title"
          :line-numbers="lineNumbers"
        />
        <UiExerciseEditor
          v-if="editable && (annotated ? editing : !files)"
          :key="version + '-' + active"
          :starter="current.code!"
          :saved-answer="copies[fileIndex]"
          :language="language"
          :path="files?.[fileIndex]?.path"
          :files="sources"
          :destination="destination"
          @open="openFile"
          @positioned="destination = undefined"
          :label="files?.[fileIndex]?.path ?? $t('run.editor')"
          @change="copies[fileIndex] = $event"
        >
          <UiCodeBar
            :code="copies[fileIndex]!"
            :language="language"
            :title="annotated ? $t('run.copy') : title"
          />
        </UiExerciseEditor>
        <div v-if="canRun && effectiveMode !== 'run-only'" class="s-columns s-program__inputs">
          <UiField v-if="predicting" :label="$t('run.prediction')">
            <UiTextarea
              v-model="answer"
              class="s-program__answer"
              :rows="2"
              :maxlength="MAX_PREDICTION_LENGTH"
              :readonly="pending"
            />
          </UiField>
          <UiField :label="$t('run.stdin')" optional>
            <UiTextarea v-model="stdin" class="s-program__answer" :rows="2" :readonly="pending" />
          </UiField>
        </div>
        <div v-if="canRun" class="s-cluster s-program__actions">
          <UiButton
            variant="primary"
            icon="play"
            :disabled="tooLong || needsAnswer"
            :loading="pending"
            @click="run()"
            >{{
              pending
                ? $t("run.running")
                : hasCodeNotes(props) && changed
                  ? $t("run.runCopy")
                  : $t("run.start")
            }}</UiButton
          >
          <UiButton
            v-if="predicting"
            class="s-program__skip"
            variant="ghost"
            size="sm"
            :disabled="tooLong"
            :aria-disabled="pending"
            @click="run(true)"
            >{{ $t("run.skip") }}</UiButton
          >
          <UiButton
            v-if="editable && annotated"
            class="s-program__edit"
            size="sm"
            :aria-expanded="editing"
            @click="editing = !editing"
            >{{ editing ? $t("run.hideCopy") : $t("run.editCopy") }}</UiButton
          >
          <UiButton
            v-if="editable && files"
            variant="ghost"
            size="sm"
            :disabled="!changed"
            @click="resetAll"
            >{{ $t("run.resetAll") }}</UiButton
          >
        </div>
        <div
          v-if="runnable && runner"
          ref="status"
          role="status"
          tabindex="-1"
          class="s-program__status"
        >
          <NuxtLinkLocale
            v-if="runner === 'guest' || failure === 'guest'"
            :to="signInTo"
            class="s-link"
            >{{ $t("run.signIn") }}</NuxtLinkLocale
          >
          <p v-else-if="runner === 'unavailable' || failure === 'unavailable'" class="s-label">
            <UiIcon name="info" />{{ $t("run.unavailable") }}
          </p>
          <p v-else-if="tooLong" class="s-label">
            <UiIcon name="alert" />{{
              $t("run.tooLong", {
                file: $n(MAX_CODE_FILE_LENGTH),
                group: $n(MAX_CODE_GROUP_LENGTH),
              })
            }}
          </p>
          <p v-else-if="failure" class="s-label">
            <UiIcon name="alert" />{{
              failure === "busy"
                ? $t("run.busy")
                : failure === "limited"
                  ? $t("run.limited")
                  : $t("run.invalid")
            }}
          </p>
          <template v-else-if="result">
            <figure v-if="answer" class="s-program__prediction">
              <figcaption class="s-eyebrow">{{ $t("run.prediction") }}</figcaption>
              <pre tabindex="0">{{ answer }}</pre>
            </figure>
            <UiRunOutput :result="result" />
          </template>
          <p v-else class="s-label s-program__empty">{{ $t("run.output") }}</p>
        </div>
      </div>
    </UiModal>
  </div>
</template>
<style scoped>
.s-program,
.s-program__workspace {
  container-type: inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
}
.s-program__inputs {
  --s-gap: var(--s-3);
}
.s-program__status .s-program__empty {
  justify-content: center;
  min-height: var(--s-16);
  padding: var(--s-4);
  border-radius: var(--s-radius-sm);
  background: var(--s-code-bg);
}
.s-program__intro {
  display: flex;
  align-items: start;
  gap: var(--s-3);
  overflow-wrap: anywhere;
}
.s-program__intro .s-button {
  flex: none;
  margin-left: auto;
}
@container (max-width: 20rem) {
  .s-program__intro {
    flex-direction: column;
  }
}
.s-program__preview :deep(.s-code__pre) {
  max-height: calc(6 * var(--_pitch) + var(--s-6));
}
.s-program__title {
  overflow-wrap: anywhere;
  font: 500 var(--s-text-xs) / 1.5 var(--s-font-mono);
}
.s-program__workspace :deep(.s-tabs__list .s-tabs__tab) {
  font: 500 var(--s-text-xs) / 1.5 var(--s-font-mono);
  max-width: 100%;
  overflow-wrap: anywhere;
}
.s-program__workspace .s-program__answer {
  --_height: auto;
  font: 400 var(--s-field-text-sm) / 1.65 var(--s-font-mono);
}
.s-program__actions {
  gap: var(--s-2);
}
.s-program__edit {
  margin-inline-start: auto;
}
@container (max-width: 32rem) {
  .s-program__actions {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
  }
  .s-program__actions:has(.s-program__skip) {
    grid-template-columns: minmax(0, 1fr);
  }
  .s-program__edit {
    margin-inline-start: 0;
  }
}
.s-program__status:focus-visible {
  outline-offset: var(--s-1);
  border-radius: var(--s-radius-sm);
}
.s-program__status:has(figure) {
  display: grid;
  border-radius: var(--s-radius-sm);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
  gap: var(--s-3);
}
.s-program__prediction {
  min-width: 0;
  padding: var(--s-3) var(--s-4);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-sm);
}
.s-program__prediction pre {
  margin-top: var(--s-3);
  max-height: 16rem;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: 400 var(--s-field-text-sm) / 1.65 var(--s-font-mono);
}
.s-program__status > p {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
</style>
