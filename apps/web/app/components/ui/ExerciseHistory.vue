<script setup lang="ts">
import { type OrderItem, MAX_EXERCISE_REVIEW_NOTE_LENGTH } from "@startodel/core";
import type { StepActions, ExerciseHistoryEntry, StepState } from "../../ui-types/exercise";

const props = defineProps<{
  actions: Pick<StepActions, "history" | "review">;
  step?: StepState;
  items?: OrderItem[];
  latest?: { createdAt: string };
}>();
const { locale } = useI18n();
const date = new Intl.DateTimeFormat(locale.value, { dateStyle: "medium", timeStyle: "medium" });
const expanded = ref(false);
const history = ref<ExerciseHistoryEntry[]>();
const historyError = ref(false);
const editing = ref<string>();
const draft = ref("");
const saving = ref(false);
const failed = ref(false);
let request = 0;

async function loadHistory() {
  const current = ++request;
  historyError.value = false;
  const entries = await props.actions.history(props.step);
  if (current !== request) return;
  history.value = entries;
  historyError.value = !entries;
}
watch([expanded, () => props.latest], ([open]) => {
  if (open) void loadHistory();
  else if (!saving.value) editing.value = undefined;
});
function edit(entry: ExerciseHistoryEntry) {
  editing.value = entry.id;
  draft.value = entry.reviewNote ?? "";
  failed.value = false;
}
async function save(id: string) {
  if (saving.value || !props.actions.review) return;
  saving.value = true;
  const result = await props.actions.review(id, draft.value.trim() || null);
  saving.value = false;
  failed.value = !result;
  if (result) {
    editing.value = undefined;
    const entry = history.value?.find((item) => item.id === id);
    if (entry) entry.reviewNote = result.reviewNote;
  }
}
</script>
<template>
  <UiCollapsible v-model:open="expanded" icon="clock" :title="$t('exercisePractice.history')">
    <div class="s-stack">
      <UiButton v-if="historyError" @click="loadHistory">{{ $t("common.retry") }}</UiButton>
      <UiPending v-else-if="!history" />
      <p v-else-if="!history.length">{{ $t("exercisePractice.empty") }}</p>
      <article class="s-stack s-history__entry" v-for="entry in history" :key="entry.id">
        <time class="s-label" :datetime="entry.createdAt">{{
          date.format(new Date(entry.createdAt))
        }}</time>
        <p v-if="entry.versionStatus !== 'current'">{{ $t("exerciseWorkbench.outdated") }}</p>
        <template v-if="'files' in entry">
          <UiCodeViewer
            v-for="(code, path) in entry.files"
            :key="path"
            :code="code"
            :title="path"
            :language="path.split('.').at(-1)"
          />
        </template>
        <ol v-else-if="'order' in entry">
          <li v-for="id in entry.order" :key="id">
            {{
              entry.versionStatus === "current"
                ? (items?.find((item) => item.id === id)?.text ?? id)
                : id
            }}
          </li>
        </ol>
        <p v-else>{{ entry.answer }}</p>
        <UiTestRunner v-if="'runResults' in entry" :report="entry" />
        <UiBadge
          v-else-if="entry.assessment"
          :icon="entry.assessment === 'got-it' ? 'check' : 'pad'"
          >{{
            entry.assessment === "got-it"
              ? $t("exercisePractice.solved")
              : $t("exercisePractice.unsolved")
          }}</UiBadge
        >
        <p v-if="'order' in entry && entry.feedback">
          {{ $t("exercisePractice.inPlace", { placed: entry.inPlace, total: entry.order.length }) }}
        </p>
        <p v-else-if="entry.feedback">{{ entry.feedback }}</p>
        <div v-if="editing === entry.id" class="s-stack s-history__note">
          <UiField
            :label="$t('exercisePractice.note')"
            :hint="entry.reviewNote ? $t('exercisePractice.clearNote') : undefined"
            :error="failed ? $t('exercisePractice.noteError') : undefined"
          >
            <UiTextarea
              v-model="draft"
              :rows="3"
              :maxlength="MAX_EXERCISE_REVIEW_NOTE_LENGTH"
              :disabled="saving"
            />
          </UiField>
          <div class="s-cluster">
            <UiButton variant="primary" size="sm" :loading="saving" @click="save(entry.id)">{{
              $t("common.save")
            }}</UiButton>
            <UiButton size="sm" :disabled="saving" @click="editing = undefined">{{
              $t("common.cancel")
            }}</UiButton>
          </div>
        </div>
        <div v-else-if="actions.review || entry.reviewNote" class="s-stack s-history__note">
          <template v-if="entry.reviewNote">
            <h4 class="s-eyebrow">{{ $t("exercisePractice.note") }}</h4>
            <p>{{ entry.reviewNote }}</p>
          </template>
          <div v-if="actions.review">
            <UiButton size="sm" :disabled="!!editing" @click="edit(entry)">
              {{
                entry.reviewNote ? $t("exercisePractice.editNote") : $t("exercisePractice.addNote")
              }}
            </UiButton>
          </div>
        </div>
      </article>
    </div>
  </UiCollapsible>
</template>
<style scoped>
.s-history__entry {
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
}
.s-history__entry + .s-history__entry {
  padding-top: var(--s-4);
  border-top: 1px solid var(--s-line);
}
.s-history__entry p {
  white-space: pre-wrap;
}
.s-history__note {
  --s-gap: var(--s-2);
}
</style>
