<template>
  <UiChapter
    id="advantages"
    :index="4"
    :kicker="$t('story.advantages.kicker')"
    :title="$t('story.advantages.title')"
  >
    <UiFacts :columns="3" signal="live">
      <UiFact icon="track" :title="$t('story.advantages.goal')">{{
        $t("story.advantages.goalText")
      }}</UiFact>
      <UiFact icon="code" :title="$t('track.sources')">{{ $t("story.advantages.sources") }}</UiFact>
      <UiFact icon="check" :title="$t('audit.title')">{{ $t("story.advantages.audit") }}</UiFact>
      <UiFact icon="plug" :title="$t('story.advantages.agent')">{{
        $t("story.advantages.agentText")
      }}</UiFact>
      <UiFact icon="github" :title="$t('home.open.license')">{{
        $t("story.advantages.host")
      }}</UiFact>
      <UiFact icon="lock" :title="$t('story.advantages.data')">{{
        $t("story.advantages.dataText")
      }}</UiFact>
    </UiFacts>
  </UiChapter>
</template>
