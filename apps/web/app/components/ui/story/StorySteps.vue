<script setup lang="ts">
const endpoint = usePublicOrigin().value + "/mcp";
const copied = ref(false);
const stacks = ["sql", "rails", "gitlab", "react", "javascript", "python"] as const;
</script>
<template>
  <UiExhibit tag="03.1" :title="$t('agent.connect')" :text="$t('story.steps.connect')">
    <UiSteps :label="$t('agent.steps')">
      <UiStep :title="$t('agent.copyUrl')" :done="copied">
        <UiCopyField multiline :label="$t('agent.url')" :value="endpoint" @copied="copied = true" />
      </UiStep>
      <UiStep :title="$t('story.steps.allow')" />
      <UiStep :title="$t('story.steps.ask')">
        <UiAgentPrompt compact :text="$t('story.steps.prompt')" />
      </UiStep>
    </UiSteps>
  </UiExhibit>
  <UiExhibit
    id="stacks"
    tag="03.2"
    :title="$t('story.stacks.title')"
    :text="$t('story.stacks.text')"
    :label="$t('story.authors.sample')"
  >
    <UiFacts :columns="2" :label="$t('story.stacks.title')">
      <UiFact
        v-for="stack in stacks"
        :key="stack"
        :level="4"
        :title="$t(`story.stacks.${stack}.name`)"
        >{{ $t(`story.stacks.${stack}.topics`) }}</UiFact
      >
    </UiFacts>
  </UiExhibit>
  <UiExhibit
    id="review"
    tag="03.3"
    :title="$t('story.steps.review')"
    :text="$t('story.steps.grill')"
    :label="$t('story.authors.sample')"
  >
    <div class="s-stack">
      <UiMasteryScale :current="1" :mark="$t('story.steps.anyTopic')" />
      <UiLeitnerRack :counts="[4, 3, 2, 1, 0]" :current="0" compact />
    </div>
  </UiExhibit>
</template>
