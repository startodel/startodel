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
      <UiFact :title="$t('story.start.access')">{{ $t("story.start.accessText") }}</UiFact>
      <UiFact :title="$t('story.start.plugin')">{{ $t("story.start.pluginText") }}</UiFact>
      <UiFact :title="$t('story.start.model')">{{ $t("story.start.modelText") }}</UiFact>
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
    <UiCard :tag="$t('story.contact.tag')">
      <div class="s-stack">
        <p>{{ $t("story.contact.text") }}</p>
        <div class="s-cluster">
          <a class="s-link" href="https://t.me/hmbanan666">{{ $t("story.contact.telegram") }}</a>
          <a class="s-link" href="https://kosarev.space">{{ $t("story.contact.site") }}</a>
          <a class="s-link" href="https://github.com/hmbanan666">{{
            $t("story.contact.github")
          }}</a>
        </div>
      </div>
    </UiCard>
  </UiChapter>
</template>
