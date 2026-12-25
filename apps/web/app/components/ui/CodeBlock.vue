<script setup lang="ts">
import type { Definition } from "../../editor/intelligence";
import type { TermProse } from "../../utils/markdown";
import {
  type CodeBlockExperiment,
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
    index?: number;
    code?: string;
    language?: string;
    title?: string;
    lineNumbers?: boolean;
    lead?: string;
    mode?: CodeBlockMode;
    prediction?: string;
    experiment?: CodeBlockExperiment;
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
const indexTag = useIndexTag();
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
// Guests can read the experiment even when they cannot edit or run the copy.
const experimentPanel = computed(() =>
  props.runnable && effectiveMode.value === "edit-code" ? props.experiment : undefined,
);
const interpretationOpen = ref(false);
const interpretationId = useId();
const comparison = useTemplateRef("comparison");
watch([() => props.experiment?.instructions, () => props.experiment?.interpretation], () => {
  interpretationOpen.value = false;
});
async function toggleInterpretation() {
  interpretationOpen.value = !interpretationOpen.value;
  if (!interpretationOpen.value) return;
  await nextTick();
  const section = comparison.value;
  const body = section?.closest<HTMLElement>(".s-modal__body");
  if (!section || !body) return;
  // Scroll only the body. A long explanation must leave the header and close button in place.
  body.scrollTop += section.getBoundingClientRect().top - body.getBoundingClientRect().top;
}
const prompt = computed(() => effectiveMode.value === "predict-output" && props.prediction);
const answer = ref("");
const stdin = ref("");
const revealed = ref(false);
const predicting = computed(() => canRun.value && !!prompt.value && !revealed.value);
const skip = computed(() => predicting.value && !answer.value.trim());
const inputOpen = ref(false);
const notesOpen = ref(false);
const hasInput = computed(() => canRun.value && effectiveMode.value !== "run-only");
const trace = computed(
  () => !props.files && canRun.value && !!prompt.value && !!props.notes?.length,
);
const inputId = useId();
const viewerId = useId();
const forecast = useTemplateRef("forecast");
const input = useTemplateRef("input");
async function toggleInput() {
  inputOpen.value = !inputOpen.value;
  await nextTick();
  input.value?.$el.focus();
}
async function toggleNotes() {
  notesOpen.value = !notesOpen.value;
  await nextTick();
  if (!notesOpen.value) return;
  const viewer = document.getElementById(viewerId);
  const body = viewer?.closest<HTMLElement>(".s-modal__body");
  if (!viewer || !body) return;
  body.scrollTop += viewer.getBoundingClientRect().top - body.getBoundingClientRect().top;
  viewer.querySelector<HTMLElement>(".s-code__notes button")?.focus();
}
function clearForecast() {
  answer.value = "";
  forecast.value?.$el.focus();
}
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
    inputOpen.value = false;
    notesOpen.value = false;
    interpretationOpen.value = false;
    revealed.value = false;
    resetAll();
    result.value = undefined;
    failure.value = undefined;
  },
);
async function run() {
  if (typeof props.runner !== "function" || pending.value || tooLong.value) return;
  const skipped = skip.value;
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
    if (skipped) answer.value = "";
    revealed.value = true;
    if (typeof response === "string") failure.value = response;
    else result.value = response;
    if (document.activeElement !== runButton) return;
    await nextTick();
    const output = status.value;
    const body = output?.closest<HTMLElement>(".s-modal__body");
    if (!output || !body) return;
    // Reveal the result without moving the Lesson or hiding code that still fits.
    const box = output.getBoundingClientRect();
    const frame = body.getBoundingClientRect();
    if (box.top < frame.top || box.bottom > frame.bottom)
      body.scrollTop += Math.min(box.top - frame.top, box.bottom - frame.bottom);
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
      size="code"
      :wide-code="hasCodeNotes(props)"
      :title="$t('block.code')"
      :description="prompt || undefined"
    >
      <template #title>
        <span v-if="index" class="s-label s-program__ref" aria-hidden="true">{{
          indexTag("block", index)
        }}</span>
        <UiIcon name="code" :size="18" />{{ $t("block.code") }}
      </template>
      <div class="s-program__workspace" @keydown.esc.capture="onEditorEscape">
        <strong v-if="files && title && title !== entry" class="s-program__title">{{
          title
        }}</strong>
        <UiProse
          v-if="experimentPanel && !annotated"
          :markdown="experimentPanel.instructions"
          size="sm"
        />
        <UiProse v-else-if="lead && !prompt" :markdown="lead" size="sm" />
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
              :key="file.path"
              :code="file.code"
              :notes="file.notes"
              :hide-notes="predicting"
              :language="language"
            />
          </template>
        </UiTabs>
        <UiCodeViewer
          v-else-if="!editable || annotated"
          :id="viewerId"
          :notes="notes"
          :external-toggle="trace"
          :hide-notes="predicting || (trace && !notesOpen)"
          :code="code!"
          :language="language"
          :title="title"
          :line-numbers="lineNumbers"
        />
        <!-- Keep the steps next to the copy even when the original has a long walkthrough. -->
        <UiProse
          v-if="experimentPanel && annotated"
          :markdown="experimentPanel.instructions"
          size="sm"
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
        <div v-if="predicting" class="s-program__forecast">
          <UiField :label="$t('run.forecast')">
            <UiTextarea
              ref="forecast"
              v-model="answer"
              :rows="2"
              :placeholder="$t('run.placeholder')"
              :maxlength="MAX_PREDICTION_LENGTH"
              :readonly="pending"
            />
          </UiField>
          <div class="s-program__hint s-label">
            <template v-if="answer">
              {{ $n(answer.length) }} / {{ $n(MAX_PREDICTION_LENGTH) }}
              <UiButton
                variant="ghost"
                size="sm"
                icon="x"
                :label="$t('run.clear')"
                :disabled="pending"
                @click="clearForecast"
              />
            </template>
            <span v-else>{{ $t("ui.optional") }}</span>
          </div>
        </div>
        <div
          v-if="
            runnable && runner && (typeof runner !== 'function' || failure || result || tooLong)
          "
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
          <UiRunOutput v-else-if="result" :result="result">
            <figure v-if="answer" class="s-program__prediction">
              <figcaption class="s-eyebrow">{{ $t("run.forecast") }}</figcaption>
              <pre tabindex="0">{{ answer }}</pre>
            </figure>
          </UiRunOutput>
        </div>
        <UiField v-if="hasInput && inputOpen" :label="$t('run.stdin')" :for="inputId" optional>
          <UiTextarea
            ref="input"
            v-model="stdin"
            class="s-program__stdin"
            :rows="2"
            :readonly="pending"
          />
        </UiField>
        <div v-if="canRun" class="s-cluster s-program__actions">
          <UiButton
            v-if="hasInput"
            variant="ghost"
            size="sm"
            class="s-program__input"
            :icon="inputOpen ? 'chevron-up' : stdin ? 'check' : 'plus'"
            :aria-controls="inputOpen ? inputId : undefined"
            :aria-expanded="inputOpen"
            @click="toggleInput"
            >{{
              inputOpen ? $t("run.hideInput") : stdin ? $t("run.hasInput") : $t("run.stdin")
            }}</UiButton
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
          <UiButton
            :variant="revealed ? 'secondary' : 'primary'"
            :icon="revealed ? 'review' : 'play'"
            :size="revealed ? 'sm' : 'md'"
            class="s-program__run"
            :disabled="tooLong"
            :loading="pending"
            @click="run"
          >
            <template v-if="revealed && prompt && !pending">
              <span class="s-program__again">{{ $t("run.again") }}</span>
              <span class="s-program__repeat">{{ $t("run.repeat") }}</span>
            </template>
            <template v-else>{{
              pending
                ? $t("run.running")
                : skip
                  ? $t("run.skip")
                  : hasCodeNotes(props) && changed
                    ? $t("run.runCopy")
                    : $t("run.start")
            }}</template></UiButton
          >
        </div>
        <div v-if="experimentPanel" ref="comparison" class="s-program__trace s-program__comparison">
          <UiButton
            variant="ghost"
            size="sm"
            :icon-right="interpretationOpen ? 'chevron-up' : 'chevron-down'"
            :aria-controls="interpretationOpen ? interpretationId : undefined"
            :aria-expanded="interpretationOpen"
            @click="toggleInterpretation"
            >{{ $t("run.interpretation") }}</UiButton
          >
          <UiProse
            v-if="interpretationOpen"
            :id="interpretationId"
            :markdown="experimentPanel.interpretation"
            size="sm"
          />
        </div>
        <div v-if="prompt && !predicting && (lead || trace)" class="s-program__trace">
          <UiProse v-if="lead" :markdown="lead" size="sm" />
          <UiButton
            v-if="trace"
            variant="ghost"
            size="sm"
            icon="list"
            :icon-right="notesOpen ? 'chevron-up' : 'chevron-down'"
            :aria-controls="viewerId"
            :aria-expanded="notesOpen"
            @click="toggleNotes"
            >{{ $t("run.walkthrough") }}</UiButton
          >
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
.s-program__ref {
  margin-right: var(--s-1);
}
.s-program__workspace {
  --_walkthrough-height: min(30rem, 50dvh);
  gap: var(--s-4);
  color: var(--s-ink);
}
.s-program__workspace :deep(.s-code__title) {
  order: -1;
}
.s-program__workspace :deep(.s-code__pre) {
  --_gutter: max(var(--s-10), var(--_digits) + var(--s-4));
  max-height: var(--_pane-height, min(20rem, 36dvh));
  padding-block: var(--s-4);
  overscroll-behavior: contain;
}
.s-program__workspace :deep(.s-code__row::before) {
  font-size: var(--s-text-xs);
}
.s-program__workspace :deep(.s-code__lang) {
  font-weight: 400;
}
.s-program__workspace :deep(.s-code__trace .s-code__pre) {
  font-size: 0.875rem;
}
.s-program__workspace :deep(.s-editor .cm-scroller) {
  max-height: min(24rem, 45dvh);
}
.s-program__forecast {
  position: relative;
}
.s-program__forecast :deep(.s-field) {
  gap: var(--s-2);
}
.s-program__forecast :deep(.s-field__label) {
  font-size: var(--s-text-md);
  min-height: var(--s-6);
  align-items: center;
}
.s-program__forecast :deep(.s-textarea) {
  --_height: var(--s-field-md);
  line-height: 1.5;
}
.s-program__hint {
  position: absolute;
  inset: 0 0 auto auto;
  height: var(--s-6);
  display: flex;
  align-items: center;
  gap: var(--s-2);
  font-weight: 400;
}
.s-program__hint > span::first-letter {
  text-transform: uppercase;
}
.s-program__hint .s-button {
  margin-right: calc(-1 * var(--s-2));
}
.s-program__workspace .s-program__stdin {
  --_height: var(--s-field-md);
  font: 400 var(--s-field-text-sm) / 1.65 var(--s-font-mono);
}
.s-program__actions {
  gap: var(--s-2);
  margin-top: calc(-1 * var(--s-1));
}
.s-program__actions .s-program__input,
.s-program__trace .s-button {
  margin-left: calc(-1 * var(--s-3));
}
.s-program__actions .s-program__input {
  font-weight: 450;
}
.s-program__status + .s-program__actions {
  margin-top: 0;
}
.s-program__actions .s-program__run {
  margin-left: auto;
}
@media (min-width: 56.25rem) {
  .s-program__repeat {
    display: none;
  }
}
@media (width < 56.25rem) {
  .s-program__again {
    display: none;
  }
}
.s-program__trace {
  display: grid;
  justify-items: start;
  gap: var(--s-2);
  border-top: 1px solid var(--s-line);
  padding-top: var(--s-3);
}
.s-program__trace :deep(.s-prose.s-prose--sm) {
  font-weight: 460;
  line-height: 1.55;
}
.s-program__trace :deep(.s-prose code) {
  font-size: 0.87em;
}
.s-program__trace .s-button {
  color: var(--s-stone);
}
.s-program__comparison {
  grid-template-columns: minmax(0, 1fr);
}
.s-program__status:focus-visible {
  outline-offset: var(--s-1);
  border-radius: var(--s-radius-sm);
}
.s-program__prediction {
  min-width: 0;
  padding: var(--s-4);
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-sm);
}
.s-program__prediction pre {
  margin-top: var(--s-3);
  max-height: 8rem;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: 400 var(--s-text-md) / 1.55 var(--s-font-read);
}
.s-program__status > p {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
@container (max-width: 34rem) {
  .s-program__status,
  .s-program__status + .s-program__actions,
  .s-program__trace {
    margin-top: calc(-1 * var(--s-1));
  }
  .s-program__trace {
    gap: var(--s-1);
  }
  .s-program__actions .s-program__run.s-button--primary {
    width: 100%;
  }
  .s-program__prediction {
    padding: var(--s-3);
  }
  .s-program__prediction pre {
    margin-top: var(--s-2);
  }
}
@container (max-width: 26rem) {
  .s-program__workspace :deep(.s-code__pre) {
    padding-block: var(--s-3);
    --_gutter: max(var(--s-8), var(--_digits) + var(--s-3));
  }
  .s-program__workspace :deep(.s-code__file) {
    gap: var(--s-2);
  }
  .s-program__workspace :deep(.s-code__row) {
    padding-right: var(--s-2);
  }
  .s-program__workspace :deep(.s-code__source) {
    margin-left: var(--s-2);
  }
  .s-program__forecast :deep(.s-field) {
    gap: var(--s-3);
    padding-top: var(--s-1);
  }
  .s-program__actions .s-program__input {
    padding-inline: var(--s-2);
    margin-left: calc(-1 * var(--s-2));
  }
  .s-program__hint {
    top: var(--s-1);
  }
  .s-program__forecast + .s-program__actions {
    margin-top: calc(-1 * var(--s-2));
  }
  .s-program__workspace :deep(.s-code__trace .s-code__pre) {
    font-size: var(--s-text-xs);
  }
  .s-program__trace :deep(.s-prose.s-prose--sm) {
    font-size: var(--s-text-md);
  }
}
</style>
