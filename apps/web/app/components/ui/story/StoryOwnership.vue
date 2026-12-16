<script setup lang="ts">
const before = `track: hash, audit
topic: hash, audit
lesson: hash, audit
term: hash, audit
block: hash, audit`;
const after = `track: textHash, textAudit
topic: summaryHash, summaryAudit
lesson: summaryHash, summaryAudit
term: hash, audit
block: hash, audit`;
</script>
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
    <UiExhibit id="audit-review" tag="03.1" :title="$t('story.fieldReview.title')">
      <template #note>
        <div class="s-cluster">
          <a class="s-link" href="https://github.com/startodel/startodel/pull/289">{{
            $t("story.fieldReview.result")
          }}</a>
          <a
            class="s-link"
            href="https://github.com/startodel/startodel/blob/main/docs/adr/0049-subject-audits.md"
            >{{ $t("story.fieldReview.decision") }}</a
          >
        </div>
      </template>
      <div class="s-stack">
        <p>{{ $t("story.fieldReview.problem") }}</p>
        <p>{{ $t("story.fieldReview.rename") }}</p>
        <UiCollapsible :title="$t('story.fieldReview.details')">
          <div class="s-stack">
            <UiLessonDiff
              class="s-story-ownership__fields"
              mode="before-after"
              :before="before"
              :after="after"
              :switcher="false"
            />
            <p>{{ $t("story.fieldReview.reason") }}</p>
          </div>
        </UiCollapsible>
      </div>
    </UiExhibit>
    <UiExhibit :title="$t('story.ownership.snapshot')" :text="$t('story.ownership.stack')">
      <div class="s-stack">
        <dl class="s-story-ownership__stats">
          <UiStat :label="$t('story.ownership.merged')" value="187" />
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
.s-story-ownership__fields.s-diff :deep(.s-diff__pre) {
  font: 400 var(--s-text-sm) / 1.65 var(--s-font-mono);
}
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
