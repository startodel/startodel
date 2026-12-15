<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";

interface PracticeStep {
  lessonId: string;
  blockId: string;
  stepId: string | null;
  lessonTitle: string;
  title: string;
  dueAt: string;
  solved: boolean;
  difficulty?: "easy" | "medium" | "hard";
  estimatedMinutes?: number;
}
const props = defineProps<{
  queue: { timeZone: string; due: PracticeStep[]; upcoming: PracticeStep[] };
  lessonTo?: (step: PracticeStep) => LinkTarget;
}>();
const { t } = useI18n();
const displayDate = useDisplayDate("short", () => props.queue.timeZone);
const groups = computed(() =>
  [
    { title: t("practiceQueue.due"), steps: props.queue.due },
    { title: t("practiceQueue.upcoming"), steps: props.queue.upcoming },
  ].filter((group) => group.steps.length),
);
const difficulty = computed(() => ({
  easy: t("practiceQueue.easy"),
  medium: t("practiceQueue.medium"),
  hard: t("practiceQueue.hard"),
}));
</script>
<template>
  <UiCard id="practice" as="section" :tag="$t('practiceQueue.title')">
    <p v-if="!groups.length" class="s-muted">{{ $t("practiceQueue.empty") }}</p>
    <div v-else class="s-stack">
      <section
        v-for="group in groups"
        :key="group.title"
        class="s-stack"
        style="--s-gap: var(--s-3)"
      >
        <h3 class="s-label">{{ group.title }}</h3>
        <div
          v-for="step in group.steps"
          :key="[step.lessonId, step.blockId, step.stepId].join('/')"
          class="s-practice-step"
        >
          <NuxtLinkLocale
            :to="
              lessonTo?.(step) ?? {
                path: '/lessons/' + step.lessonId,
                hash: '#lesson-block-' + step.blockId,
              }
            "
          >
            {{ step.title
            }}<template v-if="step.stepId">
              · {{ t("practiceQueue.step", { id: step.stepId }) }}</template
            >
          </NuxtLinkLocale>
          <p class="s-muted">{{ step.lessonTitle }}</p>
          <p class="s-label">
            {{ step.solved ? t("practiceQueue.solved") : t("practiceQueue.unsolved") }}
            <template v-if="step.difficulty"> · {{ difficulty[step.difficulty] }}</template>
            <template v-if="step.estimatedMinutes">
              · {{ t("lesson.minutes", { n: $n(step.estimatedMinutes) }) }}</template
            >
            · <time :datetime="step.dueAt">{{ displayDate(step.dueAt) }}</time>
          </p>
        </div>
      </section>
    </div>
  </UiCard>
</template>
<style scoped>
.s-practice-step {
  overflow-wrap: anywhere;
}
.s-practice-step a {
  color: var(--s-stone);
  text-decoration: underline;
}
</style>
