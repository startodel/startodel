<template>
  <UiChapter
    id="build"
    :index="6"
    :kicker="$t('story.build.kicker')"
    :title="$t('story.build.title')"
    :lead="$t('story.build.review')"
  >
    <UiCard padding="lg">
      <div class="s-stack">
        <UiChecklist
          :items="[
            { title: $t('story.build.decisions') },
            { title: $t('story.build.ci') },
            { title: $t('story.build.architecture') },
          ]"
        />
        <dl class="s-cluster">
          <UiStat :label="$t('story.build.first')" :value="$t('story.build.date')" />
          <UiStat :label="$t('story.build.merged')" value="184" />
          <UiStat :label="$t('story.build.adrs')" value="48" />
          <UiStat :label="$t('story.build.tests')" value="834" />
        </dl>
        <div class="s-cluster">
          <a class="s-link" href="https://github.com/startodel/startodel">{{
            $t("story.build.repo")
          }}</a>
          <NuxtLinkLocale class="s-link" to="/design">{{
            $t("story.build.design")
          }}</NuxtLinkLocale>
          <a class="s-link" href="https://github.com/startodel/startodel/tree/main/docs/adr">{{
            $t("story.build.decisionsLink")
          }}</a>
        </div>
      </div>
    </UiCard>
  </UiChapter>
</template>
