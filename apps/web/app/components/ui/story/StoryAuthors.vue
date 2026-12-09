<script setup lang="ts">
import { sampleContentAudit, useSampleInviteCodes } from "../../showcase/sample-specimens";
const { t } = useI18n();
const invites = useSampleInviteCodes(t("story.authors.batch"));
const funnel = computed(() => [
  { id: "first", title: t("story.authors.first"), learners: 20 },
  { id: "second", title: t("story.authors.second"), learners: 14 },
  { id: "third", title: t("story.authors.third"), learners: 9 },
]);
const lessons = computed(() => [
  {
    id: "breaks",
    title: t("story.authors.lesson"),
    blocks: [
      { blockId: "intro", level: "green" as const },
      {
        blockId: "quiz",
        level: "yellow" as const,
        category: "gaps" as const,
        comment: t("story.authors.comment"),
      },
    ],
    answers: [],
  },
]);
</script>
<template>
  <UiExhibit
    tag="03.4"
    :title="$t('story.authors.invites')"
    :text="$t('story.authors.invitesText')"
    :label="$t('story.authors.sample')"
  >
    <UiInviteCodes v-bind="invites" :heading-level="4" />
  </UiExhibit>
  <UiExhibit
    tag="03.5"
    :title="$t('analytics.title')"
    :text="$t('story.authors.analytics')"
    :label="$t('story.authors.sample')"
  >
    <UiLearnerFunnel :steps="funnel" />
  </UiExhibit>
  <UiExhibit
    tag="03.6"
    :title="$t('story.authors.gate')"
    :text="$t('story.authors.gateText')"
    :label="$t('story.authors.sample')"
  >
    <UiContentAudit
      :lessons="lessons"
      :runs="sampleContentAudit.runs"
      :heading-level="4"
    />
  </UiExhibit>
  <UiExhibit
    tag="03.7"
    :title="$t('story.authors.owner')"
    :text="$t('story.authors.ownerText')"
    :label="$t('story.authors.sample')"
  >
    <div class="s-stack">
      <UiAgentPrompt :text="$t('story.authors.ownerQuestion')" />
      <UiCard :tag="$t('story.authors.answerLabel')">
        <p>{{ $t("story.authors.ownerAnswer") }}</p>
      </UiCard>
    </div>
  </UiExhibit>
</template>
