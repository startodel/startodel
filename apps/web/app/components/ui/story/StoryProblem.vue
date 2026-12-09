<script setup lang="ts">
const endpoint = usePublicOrigin().value + "/mcp";
const copied = ref(false);
</script>
<template>
  <UiChapter
    id="problem"
    :index="2"
    :kicker="$t('story.problem.kicker')"
    :title="$t('story.problem.title')"
    :lead="$t('story.problem.lead')"
  >
    <div class="s-columns">
      <UiCard>
        <template #header
          ><UiIcon name="code" />
          <h3 class="s-subtitle">{{ $t("story.problem.developer") }}</h3></template
        >
        <p>{{ $t("story.problem.developerText") }}</p>
      </UiCard>
      <UiCard>
        <template #header
          ><UiIcon name="track" />
          <h3 class="s-subtitle">{{ $t("story.problem.team") }}</h3></template
        >
        <p>{{ $t("story.problem.teamText") }}</p>
      </UiCard>
    </div>
    <UiExhibit
      id="connect-agent"
      tag="02.1"
      :title="$t('agent.connect')"
      :text="$t('story.connect.intro')"
    >
      <UiSteps :label="$t('agent.steps')">
        <UiStep :title="$t('agent.copyUrl')" :done="copied">
          <UiCopyField
            multiline
            :label="$t('agent.url')"
            :value="endpoint"
            @copied="copied = true"
          />
        </UiStep>
        <UiStep :title="$t('story.connect.allow')" />
        <UiStep :title="$t('story.connect.ask')">
          <UiAgentPrompt compact :text="$t('story.connect.prompt')" />
        </UiStep>
      </UiSteps>
    </UiExhibit>
    <UiExhibit
      id="stacks"
      tag="02.2"
      :title="$t('story.stacks.title')"
      :text="$t('story.stacks.text')"
      :label="$t('story.sample')"
    >
      <UiFacts :columns="2" :label="$t('story.stacks.title')">
        <UiFact :level="4" :title="$t('story.stacks.sql.name')">{{
          $t("story.stacks.sql.topics")
        }}</UiFact>
        <UiFact :level="4" :title="$t('story.stacks.rails.name')">{{
          $t("story.stacks.rails.topics")
        }}</UiFact>
        <UiFact :level="4" :title="$t('story.stacks.gitlab.name')">{{
          $t("story.stacks.gitlab.topics")
        }}</UiFact>
        <UiFact :level="4" :title="$t('story.stacks.react.name')">{{
          $t("story.stacks.react.topics")
        }}</UiFact>
        <UiFact :level="4" :title="$t('story.stacks.javascript.name')">{{
          $t("story.stacks.javascript.topics")
        }}</UiFact>
        <UiFact :level="4" :title="$t('story.stacks.python.name')">{{
          $t("story.stacks.python.topics")
        }}</UiFact>
      </UiFacts>
    </UiExhibit>
  </UiChapter>
</template>
