<script setup lang="ts">
import type { BlockAudit } from "@startodel/core";
defineProps<{
  lessons: {
    id: string;
    title: string;
    blocks: {
      blockId: string;
      level: BlockAudit["level"] | "unchecked";
      category?: BlockAudit["category"] | null;
      comment?: string | null;
    }[];
    answers: { blockId: string; questionIndex: number; count: number }[];
  }[];
  runs: { id: string; createdAt: string; finishedAt: string | null }[];
}>();
const { locale } = useI18n();
const date = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }),
);
const countArgs = useCountArgs();
</script>
<template>
  <section class="s-stack">
    <UiSectionHeading :title="$t('audit.title')" />
    <p v-if="!lessons.length">{{ $t("visibility.issues.invite_needs_lesson") }}</p>
    <section v-for="lesson in lessons" :key="lesson.id" class="s-stack">
      <h3>{{ lesson.title }}</h3>
      <p>
        {{
          $t("audit.summary", {
            green: lesson.blocks.filter((b) => b.level === "green").length,
            total: lesson.blocks.length,
          })
        }}
      </p>
      <div
        v-for="block in lesson.blocks.filter((b) => b.level !== 'green')"
        :key="block.blockId"
        class="s-cluster"
      >
        <UiBadge
          :icon="block.level === 'unchecked' ? 'clock' : 'alert'"
          :tone="block.level === 'red' ? 'oxide' : block.level === 'yellow' ? 'brass' : 'neutral'"
          >{{ $t(`audit.level.${block.level}`) }}</UiBadge
        >
        <code>{{ block.blockId }}</code>
        <span v-if="block.category">{{ $t(`audit.category.${block.category}`) }}</span>
        <span v-if="block.comment">{{
          block.level === "unchecked"
            ? $t("audit.previousComment", { comment: block.comment })
            : block.comment
        }}</span>
      </div>
      <p v-for="answer in lesson.answers" :key="answer.blockId + '/' + answer.questionIndex">
        {{ $t("audit.ifEdited", { block: answer.blockId, question: answer.questionIndex + 1 }) }}
        {{ $t("audit.outdated", countArgs(answer.count), answer.count) }}
      </p>
    </section>
    <UiSectionHeading :level="3" :title="$t('audit.history')" />
    <p v-if="!runs.length">{{ $t("audit.noRuns") }}</p>
    <div v-for="run in runs" :key="run.id" class="s-cluster">
      <time :datetime="run.createdAt">{{ date.format(new Date(run.createdAt)) }}</time>
      <UiBadge :icon="run.finishedAt ? 'check' : 'clock'">{{
        run.finishedAt ? $t("audit.finished") : $t("audit.inProgress")
      }}</UiBadge>
      <time v-if="run.finishedAt" :datetime="run.finishedAt">{{
        date.format(new Date(run.finishedAt))
      }}</time>
    </div>
  </section>
</template>
