<template>
  <UiChapter
    id="ownership"
    :index="3"
    :kicker="$t('story.ownership.kicker')"
    :title="$t('story.ownership.title')"
    :lead="$t('story.ownership.lead')"
  >
    <div class="s-stack">
      <h3 class="s-subtitle">{{ $t("story.ownership.decisions") }}</h3>
      <UiFacts :columns="3" signal="live">
        <UiFact :level="4" :title="$t('story.ownership.agent')">{{
          $t("story.ownership.agentText")
        }}</UiFact>
        <UiFact :level="4" :title="$t('story.ownership.progress')">{{
          $t("story.ownership.progressText")
        }}</UiFact>
        <UiFact :level="4" :title="$t('story.ownership.audit')">{{
          $t("story.ownership.auditText")
        }}</UiFact>
      </UiFacts>
    </div>
    <UiExhibit :title="$t('story.ownership.snapshot')" :text="$t('story.ownership.stack')">
      <div class="s-stack">
        <dl class="s-story-ownership__stats">
          <UiStat :label="$t('story.ownership.merged')" value="186" />
          <UiStat :label="$t('story.ownership.adrs')" value="49" />
          <UiStat :label="$t('story.ownership.tests')" value="838" />
        </dl>
        <div class="s-cluster">
          <a class="s-link" href="https://github.com/startodel/startodel">{{
            $t("story.ownership.repo")
          }}</a>
          <a class="s-link" href="https://github.com/startodel/startodel/tree/main/docs/adr">{{
            $t("story.ownership.records")
          }}</a>
          <NuxtLinkLocale class="s-link" to="/design">{{
            $t("story.ownership.design")
          }}</NuxtLinkLocale>
        </div>
      </div>
    </UiExhibit>
  </UiChapter>
</template>
<style scoped>
.s-story-ownership__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s-2);
}
/* Inside a narrow exhibit, each figure gets its own row beside its label. */
@container s-main (max-width: 22rem) {
  .s-story-ownership__stats {
    grid-template-columns: 1fr;
    gap: var(--s-3);
  }
  .s-story-ownership__stats :deep(.s-stat) {
    grid-template-columns: var(--s-20) minmax(0, 1fr);
    align-items: center;
    gap: var(--s-2);
  }
  .s-story-ownership__stats :deep(.s-stat__value) {
    grid-area: 1 / 1;
  }
}
</style>
