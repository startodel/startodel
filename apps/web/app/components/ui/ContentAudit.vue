<script setup lang="ts">
import type { BlockAudit } from "@startodel/core";
import { useNarrow } from "../../ui-types/narrow";
import type { TableColumn } from "./Table.vue";
type Level = BlockAudit["level"] | "unchecked";
type Block = {
  blockId: string;
  level: Level;
  category?: BlockAudit["category"] | null;
  comment?: string | null;
};
type Run = { id: string; createdAt: string; finishedAt: string | null };
defineProps<{
  lessons: {
    id: string;
    title: string;
    blocks: Block[];
    answers: { blockId: string; questionIndex: number; count: number }[];
  }[];
  runs: Run[];
}>();
const { t, locale } = useI18n();
const date = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }),
);
const countArgs = useCountArgs();
const root = useTemplateRef<HTMLElement>("root");
const narrow = useNarrow(root, 560);
const blockColumns = computed<TableColumn<Block>[]>(() => [
  { key: "blockId", label: t("audit.columns.block"), width: "8rem" },
  { key: "status", label: t("audit.columns.status"), width: "10rem" },
  ...(narrow.value
    ? []
    : [
        { key: "category", label: t("audit.columns.category"), width: "9rem" },
        { key: "comment", label: t("audit.columns.comment") },
      ]),
]);
const runColumns = computed<TableColumn<Run>[]>(() => [
  { key: "createdAt", label: t("audit.columns.started") },
  { key: "status", label: t("audit.columns.status") },
  ...(narrow.value ? [] : [{ key: "finishedAt", label: t("audit.columns.finished") }]),
]);
const levelIcon = { unchecked: "clock", yellow: "alert", red: "alert", green: "check" } as const;
const levelTone = {
  unchecked: "neutral",
  yellow: "brass",
  red: "oxide",
  green: "verdigris",
} as const;
const comment = (block: Block) =>
  block.comment && block.level === "unchecked"
    ? t("audit.previousComment", { comment: block.comment })
    : block.comment;
const category = (block: Block) => (block.category ? t(`audit.category.${block.category}`) : "");
const when = (iso: string) => date.value.format(new Date(iso));
</script>
<template>
  <section ref="root" class="s-stack s-content-audit">
    <UiSectionHeading :title="$t('audit.title')" />
    <UiEmptyState
      v-if="!lessons.length"
      icon="lesson"
      compact
      :title="$t('visibility.issues.invite_needs_lesson')"
    />
    <section v-for="lesson in lessons" :key="lesson.id" class="s-content-audit__group">
      <header class="s-content-audit__head">
        <h3>{{ lesson.title }}</h3>
        <span>{{
          $t("audit.summary", {
            green: lesson.blocks.filter((b) => b.level === "green").length,
            total: lesson.blocks.length,
          })
        }}</span>
      </header>
      <UiTable
        v-if="lesson.blocks.some((b) => b.level !== 'green')"
        :columns="blockColumns"
        :rows="lesson.blocks.filter((b) => b.level !== 'green')"
        :row-key="(row) => row.blockId"
        :caption="lesson.title"
        dense
      >
        <template #cell-blockId="{ row }">
          <code class="s-content-audit__id">{{ row.blockId }}</code>
        </template>
        <template #cell-status="{ row }">
          <span class="s-content-audit__status">
            <UiBadge :icon="levelIcon[row.level]" :tone="levelTone[row.level]">{{
              $t(`audit.level.${row.level}`)
            }}</UiBadge>
            <span v-if="narrow && (row.category || row.comment)" class="s-content-audit__meta">
              <b v-if="row.category">{{ category(row) }}</b> {{ comment(row) }}
            </span>
          </span>
        </template>
        <template #cell-category="{ row }">{{ category(row) }}</template>
        <template #cell-comment="{ row }">{{ comment(row) }}</template>
      </UiTable>
      <ul v-if="lesson.answers.length" class="s-content-audit__answers">
        <li v-for="answer in lesson.answers" :key="answer.blockId + '/' + answer.questionIndex">
          {{ $t("audit.ifEdited", { block: answer.blockId, question: answer.questionIndex + 1 }) }}
          {{ $t("audit.outdated", countArgs(answer.count), answer.count) }}
        </li>
      </ul>
    </section>
    <UiSectionHeading :level="3" :title="$t('audit.history')" />
    <UiEmptyState v-if="!runs.length" icon="clock" compact :title="$t('audit.noRuns')" />
    <UiTable
      v-else
      :columns="runColumns"
      :rows="runs"
      :row-key="(row) => row.id"
      :caption="$t('audit.history')"
      dense
    >
      <template #cell-createdAt="{ row }">
        <time :datetime="row.createdAt">{{ when(row.createdAt) }}</time>
      </template>
      <template #cell-status="{ row }">
        <span class="s-content-audit__status">
          <UiBadge
            :icon="row.finishedAt ? 'check' : 'clock'"
            :tone="row.finishedAt ? 'verdigris' : 'neutral'"
            >{{ row.finishedAt ? $t("audit.finished") : $t("audit.inProgress") }}</UiBadge
          >
          <time
            v-if="narrow && row.finishedAt"
            :datetime="row.finishedAt"
            class="s-content-audit__meta"
            >{{ when(row.finishedAt) }}</time
          >
        </span>
      </template>
      <template #cell-finishedAt="{ row }">
        <time v-if="row.finishedAt" :datetime="row.finishedAt">{{ when(row.finishedAt) }}</time>
      </template>
    </UiTable>
  </section>
</template>
<style scoped>
.s-content-audit__group {
  display: grid;
  gap: var(--s-3);
}
.s-content-audit__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--s-2) var(--s-4);
}
.s-content-audit__head h3 {
  font-size: var(--s-text-md);
}
.s-content-audit__head span {
  color: var(--s-ink-3);
  font: 500 var(--s-text-xs) / 1.3 var(--s-font-mono);
  font-stretch: 75%;
}
.s-content-audit__id {
  font-family: var(--s-font-mono);
  overflow-wrap: anywhere;
}
.s-content-audit__status {
  display: grid;
  justify-items: start;
  gap: var(--s-1);
}
.s-content-audit__meta,
.s-content-audit__answers {
  color: var(--s-ink-3);
  font-size: var(--s-text-xs);
}
.s-content-audit__meta b {
  display: block;
  color: var(--s-ink-2);
  font-weight: 600;
}
.s-content-audit__answers {
  display: grid;
  gap: var(--s-1);
}
</style>
