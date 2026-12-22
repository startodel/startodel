<script setup lang="ts">
import {
  rubricAxes,
  type BlockAudit,
  type LessonRubricResult,
  type LessonRubricSummary,
} from "@startodel/core";
import { useNarrow } from "../../ui-types/narrow";
import type { TableColumn } from "./Table.vue";
type Level = BlockAudit["level"] | "unchecked";
type Finding = {
  level: Level;
  category?: BlockAudit["category"] | null;
  comment?: string | null;
};
type Subject = Omit<Finding, "level"> & { checked: boolean; level: BlockAudit["level"] | null };
type TopicSubject = Subject & { topicId: string; title: string };
type Row = Finding & { key: string; label: string; block?: boolean };
type Run = { id: string; createdAt: string; finishedAt: string | null };
const props = defineProps<{
  lessons: {
    id: string;
    title: string;
    rubric?: LessonRubricResult;
    learnerFlags?: { unclear: number; tooHard: number };
    blocks: (Finding & { blockId: string })[];
    answers: { blockId: string; questionIndex: number; count: number }[];
  }[];
  lessonRubrics?: LessonRubricSummary;
  exercises?: (Finding & { exerciseId: string; title: string })[];
  subjects?: {
    track: (Subject & { trackId: string }) | null;
    trackFlow: Subject & { trackId: string };
    topics: TopicSubject[];
    topicFlows: TopicSubject[];
    lessons: {
      lessonId: string;
      summary: Subject | null;
      flow: Subject | null;
      terms: (Subject & { termId: string; term: string })[];
    }[];
  };
  /** Omit the history when showing only audit findings. An empty list shows the empty state. */
  runs?: Run[];
  headingLevel?: 2 | 3 | 4;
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
function subjectRow(key: string, label: string, finding: Subject): Row {
  return {
    ...finding,
    key,
    label,
    level: finding.checked && finding.level ? finding.level : "unchecked",
  };
}
const groups = computed(() => {
  const { subjects } = props;
  const byLesson = new Map(subjects?.lessons.map((lesson) => [lesson.lessonId, lesson]));
  const groups = props.lessons.map((lesson) => {
    const subject = byLesson.get(lesson.id);
    const rows: Row[] = [];
    if (subject?.summary)
      rows.push(subjectRow("summary", t("audit.lessonSummary"), subject.summary));
    if (subject?.flow) rows.push(subjectRow("flow", t("audit.lessonFlow"), subject.flow));
    for (const term of subject?.terms ?? []) {
      rows.push(subjectRow("term/" + term.termId, t("audit.term", { term: term.term }), term));
    }
    for (const block of lesson.blocks) {
      if (block.level !== "green")
        rows.push({ ...block, key: "block/" + block.blockId, label: block.blockId, block: true });
    }
    return {
      id: lesson.id,
      title: lesson.title,
      rows,
      rubric: lesson.rubric,
      flags: lesson.learnerFlags,
      answers: lesson.answers,
      summary: t("audit.summary", {
        green: lesson.blocks.filter((b) => b.level === "green").length,
        total: lesson.blocks.length,
      }),
    };
  });
  if (subjects) {
    const summaries = new Map(subjects.topics.map((topic) => [topic.topicId, topic]));
    const rows: Row[] = [];
    if (subjects.track) rows.push(subjectRow("text", t("audit.trackText"), subjects.track));
    rows.push(subjectRow("flow", t("audit.trackFlow"), subjects.trackFlow));
    for (const flow of subjects.topicFlows) {
      const { topicId, title } = flow;
      const summary = summaries.get(topicId);
      if (summary)
        rows.push(subjectRow("summary/" + topicId, t("audit.topicSummary", { title }), summary));
      rows.push(subjectRow("flow/" + topicId, t("audit.topicFlow", { title }), flow));
    }
    groups.unshift({
      id: "track-and-topics",
      title: t("audit.trackAndTopics"),
      summary: "",
      rubric: undefined,
      flags: undefined,
      answers: [],
      rows,
    });
  }
  if (props.exercises?.length) {
    groups.push({
      id: "track-exercises",
      title: t("audit.trackExercises"),
      summary: t("audit.exerciseSummary", {
        green: props.exercises.filter((e) => e.level === "green").length,
        total: props.exercises.length,
      }),
      rubric: undefined,
      flags: undefined,
      answers: [],
      rows: props.exercises
        .filter((e) => e.level !== "green")
        .map((e) => ({ ...e, key: e.exerciseId, label: e.title })),
    });
  }
  return groups;
});
const weakest = computed(() =>
  props.lessonRubrics?.weakest.map(({ lessonId, minimum, axes }) => ({
    lessonId,
    title: props.lessons.find((lesson) => lesson.id === lessonId)?.title,
    minimum,
    labels: axes.map((axis) => t(`audit.axes.${axis}`)).join(", "),
  })),
);
function citation({ blockId, nextBlockId }: { blockId: string; nextBlockId?: string }) {
  return nextBlockId ? blockId + " → " + nextBlockId : blockId;
}
const columns = computed<TableColumn<Row>[]>(() => [
  {
    key: "label",
    label: props.subjects ? t("audit.columns.item") : t("audit.columns.block"),
    width: narrow.value ? "54%" : props.subjects ? "32%" : "8rem",
  },
  { key: "status", label: t("audit.columns.status"), width: narrow.value ? undefined : "10rem" },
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
  yellow: "ochre",
  red: "oxide",
  green: "sage",
} as const;
const comment = (block: Finding) =>
  block.comment && block.level === "unchecked"
    ? t("audit.previousComment", { comment: block.comment })
    : block.comment;
const category = (block: Finding) => (block.category ? t(`audit.category.${block.category}`) : "");
const when = (iso: string) => date.value.format(new Date(iso));
</script>
<template>
  <section ref="root" class="s-stack s-content-audit">
    <UiEmptyState
      v-if="!lessons.length"
      icon="lesson"
      compact
      :title="$t('visibility.issues.invite_needs_lesson')"
    />
    <section v-if="lessons.length && lessonRubrics" class="s-content-audit__group">
      <UiSectionHeading
        :level="headingLevel"
        :title="$t('audit.editorial')"
        :summary="$t('audit.coverage', lessonRubrics.counts)"
      />
      <p class="s-content-audit__meta">{{ $t("audit.gradeHelp") }}</p>
      <template v-if="weakest?.length">
        <p class="s-eyebrow">{{ $t("audit.weakest") }}</p>
        <ul class="s-content-audit__list">
          <li v-for="item in weakest" :key="item.lessonId">
            <a class="s-link" :href="'#audit-' + item.lessonId">{{ item.title }}</a>
            <span class="s-label"
              >{{ item.labels }} {{ $t("audit.score", { score: item.minimum }) }}</span
            >
          </li>
        </ul>
      </template>
    </section>
    <section
      v-for="group in groups"
      :id="'audit-' + group.id"
      :key="group.id"
      class="s-content-audit__group"
    >
      <UiSectionHeading :level="headingLevel" :title="group.title" :summary="group.summary" />
      <div v-if="group.rubric" class="s-content-audit__rubric">
        <template v-if="group.rubric.status === 'current'">
          <div class="s-content-audit__scores">
            <UiBadge icon="check" tone="stone">{{ $t("audit.current") }}</UiBadge>
            <UiBadge
              v-for="axis in rubricAxes"
              :key="axis"
              :icon="group.rubric[axis] < 4 ? 'alert' : undefined"
              :tone="group.rubric[axis] < 4 ? 'ochre' : 'neutral'"
            >
              {{ $t(`audit.axes.${axis}`) }} {{ $t("audit.score", { score: group.rubric[axis] }) }}
            </UiBadge>
          </div>
          <p>
            <code class="s-content-audit__id">{{ citation(group.rubric.evidence) }}</code>
            {{ group.rubric.evidence.distinction }}
          </p>
          <p>
            <span class="s-eyebrow">{{ $t("audit.changedCase") }}</span>
            {{ group.rubric.evidence.changedCase }}
          </p>
          <template v-for="(finding, axis) in group.rubric.findings" :key="axis">
            <div v-if="finding.correction">
              <p>
                <b>{{ $t(`audit.axes.${axis}`) }}</b>
                <code class="s-content-audit__id">{{ citation(finding) }}</code>
                {{ finding.comment }}
              </p>
              <p>
                <span class="s-eyebrow">{{ $t("audit.correction") }}</span> {{ finding.correction }}
              </p>
            </div>
          </template>
          <details
            v-if="Object.values(group.rubric.findings).some((finding) => !finding.correction)"
          >
            <summary class="s-label">{{ $t("audit.rationale") }}</summary>
            <template v-for="(finding, axis) in group.rubric.findings" :key="axis">
              <p v-if="!finding.correction">
                <b>{{ $t(`audit.axes.${axis}`) }}</b>
                <code class="s-content-audit__id">{{ citation(finding) }}</code>
                {{ finding.comment }}
              </p>
            </template>
          </details>
        </template>
        <UiBadge v-else-if="group.rubric.status === 'stale'" icon="alert" tone="ochre">{{
          $t("audit.stale")
        }}</UiBadge>
        <UiBadge v-else icon="clock">{{ $t("audit.missing") }}</UiBadge>
        <p v-if="group.flags && (group.flags.unclear || group.flags.tooHard)" class="s-label">
          {{ $t("audit.learnerFlags", group.flags) }}
        </p>
      </div>
      <UiTable
        v-if="group.rows.length"
        :columns="columns"
        :rows="group.rows"
        :row-key="(row) => row.key"
        :caption="group.title"
        dense
      >
        <template #cell-label="{ row }">
          <code v-if="row.block" class="s-content-audit__id">{{ row.label }}</code>
          <template v-else>{{ row.label }}</template>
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
      <ul v-if="group.answers.length" class="s-content-audit__answers">
        <li v-for="answer in group.answers" :key="answer.blockId + '/' + answer.questionIndex">
          {{ $t("audit.ifEdited", { block: answer.blockId, question: answer.questionIndex + 1 }) }}
          {{ $t("audit.outdated", countArgs(answer.count), answer.count) }}
        </li>
      </ul>
    </section>
    <template v-if="runs">
      <UiSectionHeading :level="headingLevel" :title="$t('audit.history')" />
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
              :tone="row.finishedAt ? 'sage' : 'neutral'"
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
    </template>
  </section>
</template>
<style scoped>
.s-content-audit__group {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
  gap: var(--s-3);
}
.s-content-audit__list,
.s-content-audit__rubric {
  display: grid;
  justify-items: start;
  gap: var(--s-2);
}
.s-content-audit__rubric {
  border-inline-start: 2px solid var(--s-line-strong);
  padding-inline-start: var(--s-3);
}
.s-content-audit__rubric summary {
  cursor: pointer;
  color: var(--s-ink);
}
.s-content-audit__rubric details p {
  margin-block-start: var(--s-2);
}
.s-content-audit__rubric .s-eyebrow {
  margin-inline-end: var(--s-1);
}
.s-content-audit__rubric .s-content-audit__id {
  background: var(--s-well);
  padding: 0 var(--s-1);
  border-radius: var(--s-radius-xs);
  margin-inline-end: var(--s-1);
}
.s-content-audit__rubric b + code {
  margin-inline-start: var(--s-2);
}
.s-content-audit__list li {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--s-1) var(--s-3);
}
.s-content-audit__scores {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-2);
}
.s-content-audit__id {
  font: 500 var(--s-text-xs) / 1.4 var(--s-font-mono);
}
.s-content-audit__status {
  display: grid;
  justify-items: start;
  gap: var(--s-1);
}
.s-content-audit__meta,
.s-content-audit__answers {
  color: var(--s-muted);
  font-size: var(--s-text-xs);
}
.s-content-audit__meta b {
  display: block;
  color: var(--s-muted);
  font-weight: 600;
}
.s-content-audit__answers {
  display: grid;
  gap: var(--s-1);
}
</style>
