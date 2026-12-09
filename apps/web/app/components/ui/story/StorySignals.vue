<template>
  <UiChapter
    id="signals"
    :index="5"
    :kicker="$t('story.signals.kicker')"
    :title="$t('story.signals.date')"
    :lead="$t('story.signals.ownerExcluded')"
  >
    <UiFacts :columns="2">
      <UiFact :title="$t('story.signals.signups')">{{ $t("story.signals.rate") }}</UiFact>
      <UiFact :title="$t('story.signals.active')">{{ $t("story.signals.activation") }}</UiFact>
      <UiFact :title="$t('story.signals.accuracy')">{{ $t("story.signals.answers") }}</UiFact>
      <UiFact :title="$t('story.signals.tracks')">{{ $t("story.signals.subjects") }}</UiFact>
    </UiFacts>
  </UiChapter>
</template>
