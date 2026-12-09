<script setup lang="ts">
import { publicTrackPath } from "../../../../shared/public-language";
const { featuredTrack } = useAppConfig();
const rememberLanguage = useSignInLanguage();
</script>
<template>
  <UiChapter
    id="start"
    :index="7"
    ground="copper"
    :kicker="$t('story.start.kicker')"
    :title="$t('story.start.title')"
  >
    <UiFacts :columns="3">
      <UiFact tag="#91" :title="$t('story.start.plugin')">{{
        $t("story.start.pluginText")
      }}</UiFact>
      <UiFact tag="#52" :title="$t('story.start.editor')">{{
        $t("story.start.editorText")
      }}</UiFact>
      <UiFact tag="#53" :title="$t('story.start.access')">{{
        $t("story.start.accessText")
      }}</UiFact>
    </UiFacts>
    <div class="s-cluster">
      <UiButton
        variant="primary"
        size="lg"
        to="/signin"
        icon-right="arrow-right"
        @click="rememberLanguage"
        >{{ $t("story.start.action") }}</UiButton
      >
      <UiButton size="lg" :to="publicTrackPath(featuredTrack.slug)">{{
        $t("story.start.track")
      }}</UiButton>
      <NuxtLinkLocale class="s-link" to="/design">{{ $t("story.build.design") }}</NuxtLinkLocale>
    </div>
  </UiChapter>
</template>
