<template>
  <UiChapter
    id="overview"
    class="s-story-overview"
    :index="1"
    heading="h1"
    :kicker="$t('story.overview.kicker')"
    :title="$t('story.overview.title')"
    :lead="$t('story.overview.lead')"
  >
    <div class="s-stack s-story-overview__intro">
      <p>{{ $t("story.overview.role") }}</p>
      <div class="s-cluster">
        <UiButton variant="primary" size="lg" icon="telegram" href="https://t.me/hmbanan666">{{
          $t("story.overview.discuss")
        }}</UiButton>
        <UiButton size="lg" href="#ownership" target="_self">{{
          $t("story.overview.explore")
        }}</UiButton>
      </div>
      <p class="s-cluster s-story-overview__history">
        <a class="s-link" href="https://github.com/startodel/startodel">{{
          $t("story.overview.history")
        }}</a>
      </p>
    </div>
    <UiCard class="s-story-overview__flow" variant="live" as="aside">
      <template #header><UiSectionHeading :title="$t('story.overview.flow')" /></template>
      <UiSteps :label="$t('story.overview.flow')">
        <UiStep :title="$t('story.overview.task')"
          ><p>{{ $t("story.overview.taskText") }}</p></UiStep
        >
        <UiStep :title="$t('story.overview.agent')"
          ><p>{{ $t("story.overview.agentText") }}</p></UiStep
        >
        <UiStep :title="$t('story.overview.platform')"
          ><p>{{ $t("story.overview.platformText") }}</p></UiStep
        >
      </UiSteps>
      <template #footer><p>{{ $t("story.overview.caption") }}</p></template>
    </UiCard>
  </UiChapter>
</template>
<style scoped>
.s-story-overview :deep(.s-chapter__title) {
  font-size: clamp(var(--s-text-3xl), 5.2cqi, var(--s-text-5xl));
}
.s-story-overview__intro {
  max-width: 62ch;
}
.s-story-overview__history,
.s-story-overview__flow :deep(.s-step__body > p:last-child),
.s-story-overview__flow :deep(.s-card__footer) {
  color: var(--s-muted);
  font-size: var(--s-text-sm);
}
.s-story-overview__flow :deep(.s-step__body) {
  gap: var(--s-1);
}
.s-story-overview__flow :deep(.s-step__title) {
  font-weight: 600;
}
@container s-main (min-width: 55rem) {
  .s-story-overview :deep(.s-chapter__inner) {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    gap: var(--s-6) var(--s-12);
  }
  .s-story-overview :deep(.s-chapter__head) {
    align-self: end;
  }
  .s-story-overview__flow {
    grid-column: 2;
    grid-row: 1 / 3;
    align-self: center;
  }
}
</style>
