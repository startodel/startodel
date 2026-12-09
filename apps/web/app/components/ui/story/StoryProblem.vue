<template>
  <UiChapter
    id="why-now"
    :index="2"
    :kicker="$t('story.problem.kicker')"
    :title="$t('story.problem.title')"
    :lead="$t('story.problem.lead')"
  >
    <UiFacts :columns="2" signal="off">
      <UiFact :title="$t('story.problem.catalog')">{{ $t("story.problem.catalogText") }}</UiFact>
      <UiFact :title="$t('story.problem.chat')">{{ $t("story.problem.chatText") }}</UiFact>
    </UiFacts>
  </UiChapter>
</template>
