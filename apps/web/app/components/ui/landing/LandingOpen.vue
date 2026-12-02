<script setup lang="ts">
defineProps<{ index: number }>();
</script>
<template>
  <UiChapter
    id="open"
    :index="index"
    :kicker="$t('home.open.kicker')"
    :title="$t('home.open.title')"
  >
    <UiFacts>
      <UiFact icon="github" :title="$t('home.open.license')">{{
        $t("home.open.licenseText")
      }}</UiFact>
      <UiFact icon="box" :title="$t('home.open.host')">{{ $t("home.open.hostText") }}</UiFact>
      <UiFact icon="plug" :title="$t('home.open.model')">{{ $t("home.open.modelText") }}</UiFact>
      <UiFact icon="lock" :title="$t('home.open.privacy')">{{
        $t("home.open.privacyText")
      }}</UiFact>
    </UiFacts>
  </UiChapter>
</template>
