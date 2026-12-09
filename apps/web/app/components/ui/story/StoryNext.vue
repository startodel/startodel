<script setup lang="ts">
const rememberLanguage = useSignInLanguage();
</script>
<template>
  <UiChapter
    id="next"
    :index="7"
    ground="copper"
    :kicker="$t('story.start.kicker')"
    :title="$t('story.start.title')"
  >
    <UiFacts :columns="3">
      <UiFact tag="#53" :title="$t('story.start.access')">{{
        $t("story.start.accessText")
      }}</UiFact>
      <UiFact tag="#91" :title="$t('story.start.plugin')">{{
        $t("story.start.pluginText")
      }}</UiFact>
      <UiFact tag="#20" :title="$t('story.start.model')">{{ $t("story.start.modelText") }}</UiFact>
    </UiFacts>
    <UiCard :tag="$t('story.start.risks')">
      <p>{{ $t("story.start.risksText") }}</p>
    </UiCard>
    <div class="s-cluster">
      <UiButton
        variant="primary"
        size="lg"
        to="/signin"
        icon-right="arrow-right"
        @click="rememberLanguage"
        >{{ $t("story.start.action") }}</UiButton
      >
      <UiButton size="lg" icon="github" href="https://github.com/startodel/startodel">{{
        $t("story.build.repo")
      }}</UiButton>
    </div>
  </UiChapter>
</template>
