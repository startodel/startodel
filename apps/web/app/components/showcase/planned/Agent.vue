<script setup lang="ts">
import { sampleAgentFit } from "./sample-people";
</script>
<template>
  <ShowcaseSpecimen
    id="planned-agent-fit-compact"
    label="UiAgentFit · compact"
    note="For the Dashboard. The word opens the four signals"
  >
    <UiAgentFit size="compact" v-bind="sampleAgentFit.good" />
    <UiAgentFit size="compact" v-bind="sampleAgentFit.attention" />
    <UiAgentFit size="compact" v-bind="sampleAgentFit.poor" />
    <UiAgentFit size="compact" v-bind="sampleAgentFit.unknown" />
  </ShowcaseSpecimen>
  <ShowcaseSpecimen
    id="planned-agent-fit"
    label="UiAgentFit · full"
    note="For Settings. A prompt appears when a signal is off"
    layout="block"
  >
    <UiAgentFit v-bind="sampleAgentFit.attention" />
  </ShowcaseSpecimen>
  <ShowcaseSpecimen id="planned-agent-fit-results" label="UiAgentFit · results" layout="grid">
    <UiAgentFit v-bind="sampleAgentFit.good" />
    <UiAgentFit v-bind="sampleAgentFit.poor" />
    <UiAgentFit v-bind="sampleAgentFit.unknown" />
  </ShowcaseSpecimen>
</template>
