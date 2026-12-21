<script setup lang="ts">
import type { BlockAudit } from "@startodel/core";
import type { LearnerCounts } from "../../ui-types/analytics";
import type { InviteCodeRow, TrackPageLinks } from "../../ui-types/track";
type Level = BlockAudit["level"] | "unchecked";
const props = defineProps<{
  links: TrackPageLinks;
  audit?: {
    inviteReady: boolean;
    lessons: { blocks: { level: Level }[] }[];
    subjects?: { counts: Record<Level, number> };
  } | null;
  learners?: LearnerCounts;
  codes?: InviteCodeRow[];
  auditLoading?: boolean;
  analyticsLoading?: boolean;
  failed?: boolean;
}>();
const emit = defineEmits<{ expand: []; retry: [] }>();
const details = useTemplateRef("details");
function toggle() {
  if (details.value?.open) emit("expand");
}
const { t, n } = useI18n();
const cards = computed(() => {
  const { audit, learners, codes, links } = props;
  const levels = { green: 0, red: 0, yellow: 0, unchecked: 0 };
  let total = 0;
  for (const lesson of audit?.lessons ?? []) {
    total += lesson.blocks.length;
    for (const block of lesson.blocks) levels[block.level]++;
  }
  return [
    {
      title: t("audit.title"),
      loading: props.auditLoading,
      to: links.audit,
      icon: "check" as const,
      stat: audit && { label: t("audit.greenBlocks"), value: n(levels.green) + " / " + n(total) },
      facts: [
        [t("audit.redBlocks"), levels.red],
        [t("audit.yellowBlocks"), levels.yellow],
        [t("audit.uncheckedBlocks"), levels.unchecked],
        ...(audit?.subjects
          ? ([
              [
                t("audit.subjectFindings"),
                audit.subjects.counts.red + audit.subjects.counts.yellow,
              ],
              [t("audit.uncheckedSubjects"), audit.subjects.counts.unchecked],
            ] as const)
          : []),
      ] as const,
      ready: audit?.inviteReady,
    },
    {
      title: t("analytics.title"),
      loading: props.analyticsLoading,
      to: links.analytics,
      icon: "progress" as const,
      stat: learners && { label: t("analytics.totalLearners"), value: n(learners.learners) },
      facts: learners
        ? ([
            [t("analytics.started"), learners.started],
            [t("analytics.active7"), learners.active7],
            [t("analytics.active30"), learners.active30],
            [t("analytics.completion"), learners.completed],
          ] as const)
        : [],
    },
    {
      title: t("invite.title"),
      loading: false,
      to: links.codes,
      icon: "key" as const,
      stat: codes && { label: t("invite.issued"), value: n(codes.length) },
      facts: codes
        ? ([
            [t("invite.redeemedCount"), codes.filter((code) => code.status === "redeemed").length],
            [t("invite.revokedCount"), codes.filter((code) => code.status === "revoked").length],
          ] as const)
        : [],
    },
  ].filter((card) => card.to);
});
</script>
<template>
  <details ref="details" class="s-track-summary" @toggle="toggle">
    <summary class="s-label">{{ t("track.authorSummary") }}</summary>
    <div class="s-columns">
      <UiCard v-for="card in cards" :key="card.title" :to="card.to" :aria-label="card.title">
        <template #header>
          <UiIcon :name="card.icon" />
          <h2 class="s-track-summary__title">{{ card.title }}</h2>
          <UiIcon name="arrow-right" :size="14" />
        </template>
        <dl v-if="card.stat" class="s-track-summary__facts">
          <div class="s-track-summary__row">
            <dt>{{ card.stat.label }}</dt>
            <dd>{{ card.stat.value }}</dd>
          </div>
          <div v-for="[label, value] in card.facts" :key="label" class="s-track-summary__row">
            <dt>{{ label }}</dt>
            <dd>{{ n(value) }}</dd>
          </div>
        </dl>
        <p v-else-if="card.loading" role="status">{{ t("ui.loading") }}</p>
        <p v-else>{{ t("common.error") }}</p>
        <UiBadge
          v-if="card.ready !== undefined"
          class="s-track-summary__badge"
          :icon="card.ready ? 'check' : 'clock'"
          :tone="card.ready ? 'sage' : 'ochre'"
        >
          {{ card.ready ? t("audit.inviteReady") : t("audit.inviteNotReady") }}
        </UiBadge>
      </UiCard>
    </div>
    <UiButton v-if="failed" @click="emit('retry')">{{ t("common.retry") }}</UiButton>
  </details>
</template>
<style scoped>
.s-track-summary > summary {
  cursor: pointer;
  padding-block: var(--s-4);
  color: var(--s-stone);
  border-top: 1px solid var(--s-line);
}
.s-track-summary__title {
  flex: 1;
  font-size: var(--s-text-md);
  font-weight: 600;
}
.s-track-summary__facts {
  display: grid;
  gap: var(--s-1);
}
.s-track-summary__row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--s-3);
  color: var(--s-muted);
  font-size: var(--s-text-sm);
}
.s-track-summary__row dd {
  color: var(--s-ink);
  font-family: var(--s-font-mono);
  font-variant-numeric: tabular-nums;
}
.s-track-summary__badge {
  margin-top: var(--s-3);
}
</style>
