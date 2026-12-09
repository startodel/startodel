<template>
  <UiChapter
    id="who-pays"
    :index="4"
    :kicker="$t('story.pricing.kicker')"
    :title="$t('story.pricing.title')"
    :lead="$t('story.pricing.lead')"
  >
    <UiFacts :columns="3">
      <UiFact :title="$t('story.pricing.teams')">{{ $t("story.pricing.teamsText") }}</UiFact>
      <UiFact :title="$t('story.pricing.authors')">{{ $t("story.pricing.authorsText") }}</UiFact>
      <UiFact :title="$t('story.pricing.hosting')">{{ $t("story.pricing.hostingText") }}</UiFact>
    </UiFacts>
  </UiChapter>
</template>
