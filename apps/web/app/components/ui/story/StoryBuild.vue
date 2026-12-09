<template>
  <UiChapter
    id="build"
    :index="6"
    :kicker="$t('story.build.kicker')"
    :title="$t('story.build.title')"
  >
    <UiCard padding="lg">
      <div class="s-stack">
        <UiChecklist
          :items="[
            { title: $t('story.build.decisions') },
            { title: $t('story.build.review') },
            { title: $t('story.build.ci') },
          ]"
        />
        <dl class="s-cluster">
          <UiStat :label="$t('story.build.first')" :value="$t('story.build.date')" />
          <UiStat :label="$t('story.build.merged')" value="170+" />
          <UiStat :label="$t('story.build.adrs')" value="45" />
          <UiStat :label="$t('story.build.tests')" value="800+" />
          <UiStat :label="$t('story.build.tools')" value="60" />
          <UiStat :label="$t('story.build.design')" value="Signal" />
        </dl>
        <div class="s-cluster">
          <a class="s-link" href="https://github.com/startodel/startodel">{{
            $t("story.build.repo")
          }}</a>
          <NuxtLinkLocale class="s-link" to="/design">{{
            $t("story.build.design")
          }}</NuxtLinkLocale>
          <a class="s-link" href="https://github.com/startodel/startodel/tree/main/docs/adr">{{
            $t("story.build.adrs")
          }}</a>
          <a class="s-link" href="https://github.com/orgs/startodel/projects/1">{{
            $t("story.build.roadmap")
          }}</a>
        </div>
      </div>
    </UiCard>
  </UiChapter>
</template>
