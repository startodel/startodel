<template>
  <UiChapter
    id="results"
    :index="5"
    :kicker="$t('story.results.kicker')"
    :title="$t('story.results.title')"
    :lead="$t('story.results.lead')"
  >
    <div class="s-stack">
      <dl class="s-story-results__stats">
        <UiStat live :label="$t('story.results.registered')" value="17" />
        <UiStat live :label="$t('story.results.active')" value="6" />
        <UiStat live :label="$t('story.results.read')" value="5" />
      </dl>
      <p>{{ $t("story.results.summary") }}</p>
    </div>
    <UiCollapsible :title="$t('story.results.details')">
      <div class="s-stack">
        <dl class="s-story-results__definitions">
          <div>
            <dt>{{ $t("story.results.activity") }}</dt>
            <dd>{{ $t("story.results.activityText") }}</dd>
          </div>
          <div>
            <dt>{{ $t("story.results.connections") }}</dt>
            <dd>{{ $t("story.results.connectionsText") }}</dd>
          </div>
          <div>
            <dt>{{ $t("story.results.quiz") }}</dt>
            <dd>{{ $t("story.results.quizText") }}</dd>
          </div>
          <div>
            <dt>{{ $t("story.results.returns") }}</dt>
            <dd>{{ $t("story.results.returnsText") }}</dd>
          </div>
        </dl>
        <p class="s-muted">{{ $t("story.results.funnel") }}</p>
      </div>
    </UiCollapsible>
  </UiChapter>
</template>
<style scoped>
.s-story-results__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s-4);
}
.s-story-results__stats :deep(.s-stat) {
  align-content: start;
  gap: var(--s-2);
}
.s-story-results__stats :deep(.s-stat__value) {
  grid-row: 1;
  font-size: clamp(var(--s-text-3xl), 6cqi, var(--s-text-5xl));
}
.s-story-results__stats :deep(.s-stat__label) {
  font: 500 var(--s-text-md) / 1.4 var(--s-font-read);
  letter-spacing: normal;
  text-transform: none;
  color: var(--s-muted);
}
.s-story-results__definitions {
  display: grid;
  max-width: 75ch;
  gap: var(--s-4);
}
.s-story-results__definitions dt {
  font-weight: 600;
}
.s-story-results__definitions dd {
  color: var(--s-muted);
  margin: var(--s-1) 0 0;
}
@container s-main (max-width: 32rem) {
  .s-story-results__stats {
    grid-template-columns: 1fr;
  }
  .s-story-results__stats :deep(.s-stat) {
    grid-template-columns: 2.5ch minmax(0, 1fr);
    align-items: center;
    column-gap: var(--s-4);
    font-size: var(--s-text-3xl);
  }
}
</style>
