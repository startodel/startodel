<script setup lang="ts">
import type { PublicExercise } from "@startodel/core";
import { exerciseMarkdown } from "../../../shared/exercise";

type Choice = "later" | "done-for-now";
const props = defineProps<{
  exercise: PublicExercise;
  lang?: string;
  queued: boolean;
  defer: (action: Choice) => Promise<boolean>;
}>();
const { difficultyLabel } = useLearningLabels();
const { locale } = useI18n();
const open = ref(false);
const busy = ref(false);
const failed = ref(false);
async function defer(action: Choice) {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  const saved = await props.defer(action);
  busy.value = false;
  failed.value = !saved;
  if (saved && action === "done-for-now") open.value = false;
}
</script>
<template>
  <div class="s-stack s-announcement">
    <div class="s-stack s-announcement__task">
      <UiProse class="s-announcement__goal" :markdown="exercise.statement.goal" />
      <UiProse size="sm" :markdown="exercise.introduction" />
    </div>
    <div class="s-cluster s-label" :lang="locale">
      <span><UiIcon name="progress" />{{ difficultyLabel(exercise.difficulty) }}</span>
      <span>
        <UiIcon name="clock" />{{
          $t("lesson.minutes", { n: $n(exercise.statement.estimatedMinutes) })
        }}
      </span>
    </div>
    <div class="s-cluster" :lang="locale">
      <UiModal v-model:open="open" size="side" :title="$t('block.exercise')">
        <template #trigger>
          <UiButton variant="primary" icon-right="arrow-right">{{
            $t("exercisePractice.solve")
          }}</UiButton>
        </template>
        <UiProse
          class="s-announcement__content"
          :lang="lang"
          :markdown="exerciseMarkdown(exercise)"
        />
        <template #footer>
          <p v-if="failed" role="alert">{{ $t("exercisePractice.error") }}</p>
          <UiButton :loading="busy" @click="defer('done-for-now')">
            {{ $t("exercisePractice.done") }}
          </UiButton>
        </template>
      </UiModal>
      <span role="status">
        <UiBadge v-if="queued" icon="check" tone="stone">{{
          $t("exercisePractice.queued")
        }}</UiBadge>
        <UiButton v-else :loading="busy" @click="defer('later')">
          {{ $t("exercisePractice.later") }}
        </UiButton>
      </span>
      <p v-if="failed && !open" role="alert">{{ $t("exercisePractice.error") }}</p>
    </div>
  </div>
</template>
<style scoped>
.s-announcement {
  --s-gap: var(--s-4);
}
.s-announcement__task {
  --s-gap: var(--s-1);
}
.s-announcement__goal {
  font-weight: 600;
}
.s-announcement__content.s-prose :deep(pre code) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.s-announcement .s-label span {
  display: inline-flex;
  align-items: center;
  gap: var(--s-2);
}
</style>
