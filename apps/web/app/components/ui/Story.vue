<template>
  <div>
    <UiStoryOverview />
    <UiStoryProblem />
    <UiChapter
      id="mvp"
      :index="3"
      :kicker="$t('story.steps.kicker')"
      :title="$t('story.steps.title')"
      :lead="$t('story.steps.lead')"
    >
      <UiStorySteps />
      <UiStoryAuthors />
    </UiChapter>
    <UiStoryPricing />
    <UiStorySignals />
    <UiStoryBuild />
    <UiStoryNext />
  </div>
</template>
