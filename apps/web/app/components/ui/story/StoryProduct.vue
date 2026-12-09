<script setup lang="ts">
import { sampleContentAudit } from "../../showcase/sample-specimens";

const { t } = useI18n();
const lessons = computed(() => [
  {
    id: "query-plan",
    title: t("story.gate.lesson"),
    blocks: [
      { blockId: "intro", level: "green" as const },
      {
        blockId: "quiz",
        level: "yellow" as const,
        category: "gaps" as const,
        comment: t("story.gate.comment"),
      },
    ],
    answers: [],
  },
]);
</script>
<template>
  <UiChapter
    id="product"
    :index="4"
    :kicker="$t('story.product.kicker')"
    :title="$t('story.product.title')"
  >
    <UiFacts :columns="3">
      <UiFact tag="01" :title="$t('story.product.task')">{{ $t("story.product.taskText") }}</UiFact>
      <UiFact tag="02" :title="$t('story.product.learn')">{{
        $t("story.product.learnText")
      }}</UiFact>
      <UiFact tag="03" :title="$t('story.product.review')">{{
        $t("story.product.reviewText")
      }}</UiFact>
    </UiFacts>
    <UiExhibit
      id="review"
      tag="04.1"
      :title="$t('story.repetition.title')"
      :text="$t('story.repetition.text')"
      :label="$t('story.sample')"
    >
      <div class="s-stack">
        <UiSectionHeading :level="4" :title="$t('mastery.scale')" />
        <UiMasteryScale :current="1" :mark="$t('story.repetition.topic')" />
        <UiSectionHeading :level="4" :title="$t('review.boxes')" />
        <UiLeitnerRack :counts="[1, 0, 0, 0, 0]" :current="0" compact />
      </div>
    </UiExhibit>
    <UiExhibit
      id="invite-gate"
      tag="04.2"
      :title="$t('story.gate.title')"
      :text="$t('story.gate.text')"
      :label="$t('story.sample')"
      :status="$t('audit.inviteNotReady')"
    >
      <UiContentAudit :lessons="lessons" :runs="sampleContentAudit.runs" :heading-level="4" />
    </UiExhibit>
    <div class="s-cluster">
      <UiButton to="/" icon-right="arrow-right">{{ $t("story.product.action") }}</UiButton>
    </div>
  </UiChapter>
</template>
