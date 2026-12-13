<script setup lang="ts">
import {
  isClarityKind,
  useFlagAction,
  type LessonFeedback,
  type PersonalFlag,
} from "../../ui-types/comments";

const props = defineProps<{ feedback: LessonFeedback }>();
const { t } = useI18n();
const { busy, failure, submit } = useFlagAction();
const kinds = ["unclear", "too-hard"] as const;
const label = (kind: PersonalFlag["kind"]) =>
  kind === "unclear" ? t("comments.unclear") : t("comments.tooHard");
const mine = computed(() =>
  props.feedback.flags.filter((f) => f.blockId === null && isClarityKind(f.kind)),
);
const drafts = reactive(new Map<string, string>());
function update(flag: PersonalFlag) {
  return submit(async () => {
    await props.feedback.save({
      kind: flag.kind,
      comment: drafts.get(flag.id)?.trim() ?? flag.comment,
    });
    drafts.delete(flag.id);
  });
}
function withdraw(id: string) {
  return submit(async () => {
    await props.feedback.withdraw(id);
    drafts.delete(id);
  });
}
</script>
<template>
  <section class="s-lesson-clarity" :aria-label="t('comments.clarityQuestion')">
    <div class="s-cluster">
      <p>{{ t("comments.clarityQuestion") }}</p>
      <div v-if="!mine.length" class="s-cluster s-lesson-clarity__choices">
        <UiButton
          v-for="kind in kinds"
          :icon="kind === 'too-hard' ? 'scale' : 'unclear'"
          :key="kind"
          size="sm"
          :disabled="busy"
          @click="submit(() => feedback.save({ kind }))"
          >{{ label(kind) }}</UiButton
        >
      </div>
    </div>
    <form
      v-for="flag in mine"
      :key="flag.id"
      :aria-label="label(flag.kind)"
      @submit.prevent="update(flag)"
    >
      <div role="status"><UiBadge icon="check">{{ label(flag.kind) }}</UiBadge></div>
      <UiField
        :label="flag.kind === 'unclear' ? t('comments.unclearDetail') : t('comments.tooHardDetail')"
      >
        <UiInput
          size="sm"
          :model-value="drafts.get(flag.id) ?? flag.comment"
          :maxlength="500"
          :disabled="busy"
          @update:model-value="drafts.set(flag.id, $event ?? '')"
        />
      </UiField>
      <div class="s-cluster s-lesson-clarity__choices">
        <UiButton
          type="submit"
          size="sm"
          :disabled="busy || (drafts.get(flag.id) ?? flag.comment).trim() === flag.comment"
          >{{ t("comments.update") }}</UiButton
        >
        <UiButton variant="ghost" size="sm" :disabled="busy" @click="withdraw(flag.id)">{{
          t("comments.withdraw")
        }}</UiButton>
      </div>
    </form>
    <p v-if="failure" role="alert">{{ failure }}</p>
  </section>
</template>
<style scoped>
.s-lesson-clarity,
.s-lesson-clarity form {
  display: grid;
  gap: var(--s-2);
  min-width: 0;
}
.s-lesson-clarity {
  max-width: var(--s-read-measure);
  font-size: var(--s-text-sm);
  color: var(--s-muted);
}
.s-lesson-clarity__choices {
  gap: var(--s-2);
}
.s-lesson-clarity__choices :deep(.s-button) {
  min-height: 2.75rem;
}
</style>
