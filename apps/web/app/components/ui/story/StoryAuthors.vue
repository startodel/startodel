<script setup lang="ts">
import { sampleContentAudit, useSampleInviteCodes } from "../../showcase/sample-specimens";
const { t } = useI18n();
const invites = useSampleInviteCodes(t("home.board.title"));
const funnel = computed(() => [
  { id: "buffers", title: t("home.board.buffers"), learners: 8 },
  { id: "pressure", title: t("home.board.pressure"), learners: 7 },
  { id: "pipeline", title: t("home.board.pipeline"), learners: 3 },
]);
const lessons = computed(() => [
  {
    id: "backpressure",
    title: t("home.lesson.sample"),
    blocks: [
      { blockId: "buffer", level: "green" as const },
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
  <UiChapter
    id="authors"
    :index="5"
    :kicker="$t('story.authors.kicker')"
    :title="$t('story.authors.title')"
    :lead="$t('story.authors.lead')"
  >
    <UiExhibit
      tag="05.1"
      :title="$t('story.authors.invites')"
      :text="$t('story.authors.invitesText')"
      :label="$t('story.authors.sample')"
    >
      <UiInviteCodes v-bind="invites" />
    </UiExhibit>
    <UiExhibit
      tag="05.2"
      :title="$t('analytics.title')"
      :text="$t('story.authors.analytics')"
      :label="$t('story.authors.sample')"
    >
      <UiLearnerFunnel :steps="funnel" />
    </UiExhibit>
    <UiExhibit
      tag="05.3"
      :title="$t('story.authors.gate')"
      :text="$t('story.authors.gateText')"
      :label="$t('story.authors.sample')"
    >
      <UiContentAudit :lessons="lessons" :runs="sampleContentAudit.runs" />
    </UiExhibit>
    <UiExhibit
      tag="05.4"
      :title="$t('story.authors.owner')"
      :text="$t('story.authors.ownerText')"
      :label="$t('story.authors.sample')"
    >
      <div class="s-stack">
        <UiAgentPrompt :text="$t('story.authors.ownerQuestion')" tool="get_signup_funnel" />
        <UiCard :tag="$t('story.authors.answerLabel')">
          <p>{{ $t("story.authors.ownerAnswer") }}</p>
        </UiCard>
      </div>
    </UiExhibit>
    <UiCard>
      <h3 class="s-subtitle">{{ $t("story.authors.public") }}</h3>
      <p>{{ $t("story.authors.publicText") }}</p>
    </UiCard>
  </UiChapter>
</template>
