<template>
  <UiChapter
    id="next"
    :index="6"
    :kicker="$t('story.next.kicker')"
    :title="$t('story.next.title')"
    :lead="$t('story.next.lead')"
  >
    <div class="s-columns">
      <p>{{ $t("story.next.buyer") }}</p>
      <UiCard variant="outline">
        <template #header><span class="s-label">{{ $t("story.next.step") }}</span></template>
        <div class="s-stack">
          <h3 class="s-subtitle">{{ $t("story.next.pilot") }}</h3>
          <p>{{ $t("story.next.pilotText") }}</p>
        </div>
      </UiCard>
    </div>
    <p class="s-muted">{{ $t("story.next.risk") }}</p>
  </UiChapter>
</template>
