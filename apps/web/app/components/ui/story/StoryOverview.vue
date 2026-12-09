<template>
  <UiChapter
    id="overview"
    :index="1"
    heading="h1"
    :kicker="$t('story.kicker')"
    :title="$t('story.overview.title')"
    :lead="$t('story.overview.lead')"
  >
    <UiStoryMap />
  </UiChapter>
</template>
