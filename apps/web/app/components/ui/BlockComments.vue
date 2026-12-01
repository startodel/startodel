<script setup lang="ts">
import type { FlagKind } from "@startodel/core";
import { useFlagKinds, type LessonFeedback } from "../../ui-types/comments";

const props = defineProps<{ feedback: LessonFeedback; blockId?: string; blockLabel?: string }>();
const { t } = useI18n();
const { options } = useFlagKinds();
const id = useId();
const open = ref(false);
const busy = ref(false);
const failure = ref("");
const kind = ref<FlagKind>("unclear");
const comment = ref("");
const mine = computed(() =>
  props.feedback.flags.filter((f) => f.blockId === (props.blockId ?? null)),
);
const selected = computed(() => mine.value.find((f) => f.kind === kind.value));
const label = computed(() =>
  props.blockLabel
    ? t("comments.flagBlock", { block: props.blockLabel })
    : t("comments.flagLesson"),
);
watch(open, (value) => {
  if (value) {
    kind.value = mine.value[0]?.kind ?? "unclear";
    comment.value = selected.value?.comment ?? "";
    failure.value = "";
  }
});
watch(kind, () => {
  comment.value = selected.value?.comment ?? "";
  failure.value = "";
});
async function send(withdraw = false) {
  if (busy.value) return;
  busy.value = true;
  failure.value = "";
  try {
    if (withdraw && selected.value) await props.feedback.withdraw(selected.value.id);
    else
      await props.feedback.save({
        kind: kind.value,
        comment: comment.value.trim(),
        blockId: props.blockId,
      });
    open.value = false;
  } catch (error) {
    failure.value =
      (error as { statusCode?: number }).statusCode === 429
        ? t("comments.limited")
        : t("comments.failed");
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <UiPopover v-model:open="open" :title="label" align="start">
    <template #trigger>
      <button
        type="button"
        class="s-comments-trigger"
        :aria-label="mine.length ? label + ', ' + t('comments.flagged') : label"
        :title="label"
      >
        <UiIcon :name="mine.length ? 'check' : 'comment'" :size="14" />
        <span>{{
          mine.length ? t("comments.flagged") : blockId ? t("comments.flag") : label
        }}</span>
      </button>
    </template>
    <form class="s-comments__form" @submit.prevent="send()">
      <UiChoiceChips
        v-model="kind"
        :legend="t('comments.kind')"
        :name="id"
        :options="options"
        :disabled="busy"
      />
      <UiField :label="t('comments.text')" :error="failure || undefined">
        <UiTextarea v-model="comment" :rows="2" :maxlength="500" :disabled="busy" />
      </UiField>
      <div class="s-comments__actions">
        <UiButton type="submit" size="sm" :loading="busy">{{
          selected ? t("comments.update") : t("comments.send")
        }}</UiButton>
        <UiButton v-if="selected" size="sm" variant="ghost" :disabled="busy" @click="send(true)">{{
          t("comments.withdraw")
        }}</UiButton>
      </div>
    </form>
  </UiPopover>
</template>
<style scoped>
.s-comments-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--s-1);
  min-height: var(--s-control-sm);
  padding: 0 var(--s-2);
  border-radius: var(--s-radius-sm);
  color: var(--s-ink-2);
  font-size: var(--s-text-xs);
  line-height: 1.3;
}
.s-comments-trigger:hover,
.s-comments-trigger[data-state="open"] {
  background: var(--s-sunken);
  color: var(--s-ink);
}
.s-comments__form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
  max-height: calc(var(--reka-popover-content-available-height, 100dvh) - 4rem);
  overflow-y: auto;
  padding: var(--s-1);
}
.s-comments__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-2);
}
</style>
