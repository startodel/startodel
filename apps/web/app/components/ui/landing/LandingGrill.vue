<script setup lang="ts">
import { DEFAULT_GRILL_SIZE } from "@startodel/core";
</script>
<template>
  <UiLandingBand id="grill" :title="$t('home.grill.title')">
    <template #intro>
      <p>{{ $t("home.grill.intro", { count: DEFAULT_GRILL_SIZE }) }}</p>
      <h3 class="s-label">{{ $t("home.grill.verdicts") }}</h3>
      <div class="s-cluster">
        <UiVerdict verdict="strong" /><UiVerdict verdict="partial" /><UiVerdict verdict="weak" />
      </div>
    </template>
    <UiGrillQuestion
      :number="1"
      :total="DEFAULT_GRILL_SIZE"
      :topic="{ title: $t('home.graph.plans') }"
      :prompt="$t('home.grill.question')"
    >
      <UiGrillJudgment
        verdict="partial"
        :answer="$t('home.grill.answer')"
        :feedback="$t('home.grill.feedback')"
      />
    </UiGrillQuestion>
  </UiLandingBand>
</template>
