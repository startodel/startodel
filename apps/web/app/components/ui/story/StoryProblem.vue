<template>
  <UiChapter
    id="problem"
    :index="2"
    :kicker="$t('story.problem.kicker')"
    :title="$t('story.problem.title')"
    :lead="$t('story.problem.lead')"
  >
    <div class="s-columns">
      <UiCard>
        <template #header
          ><UiIcon name="code" />
          <h3 class="s-subtitle">{{ $t("story.problem.developer") }}</h3></template
        >
        <p>{{ $t("story.problem.developerText") }}</p>
      </UiCard>
      <UiCard>
        <template #header
          ><UiIcon name="track" />
          <h3 class="s-subtitle">{{ $t("story.problem.team") }}</h3></template
        >
        <p>{{ $t("story.problem.teamText") }}</p>
      </UiCard>
    </div>
  </UiChapter>
</template>
