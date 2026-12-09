<template>
  <UiChapter
    id="build"
    :index="6"
    :kicker="$t('story.build.kicker')"
    :title="$t('story.build.title')"
    :lead="$t('story.build.architecture')"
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
          <UiStat :label="$t('story.build.merged')" value="178" />
          <UiStat :label="$t('story.build.adrs')" value="48" />
          <UiStat :label="$t('story.build.tests')" value="826" />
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
        </div>
      </div>
    </UiCard>
  </UiChapter>
</template>
