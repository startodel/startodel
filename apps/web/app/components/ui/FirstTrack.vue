<script setup lang="ts">
import type { LinkTarget } from "../../ui-types/nav";
import { firstTrackConnectTo } from "../../utils/connect-agents";

defineProps<{
  connected: boolean;
  prompt: string;
  connectTo?: LinkTarget;
  browseTo: LinkTarget;
}>();
</script>
<template>
  <div class="s-home-start">
    <UiPageHeader :title="$t('homeStart.title')" :description="$t('homeStart.lead')" />
    <div class="s-home-start__paths">
      <UiNextUp
        v-if="connected"
        :kicker="$t('dashboard.waiting')"
        :title="$t('dashboard.first')"
        :why="$t('dashboard.sendPrompt')"
        :prompt="prompt"
      />
      <UiCard v-else variant="raised">
        <div class="s-home-start__path">
          <h2 class="s-card-title">{{ $t("homeStart.connectTitle") }}</h2>
          <p>{{ $t("homeStart.connectText") }}</p>
          <UiButton variant="primary" icon="plug" :to="connectTo ?? firstTrackConnectTo">{{
            $t("dashboard.connect")
          }}</UiButton>
        </div>
      </UiCard>
      <UiCard variant="raised">
        <div class="s-home-start__path">
          <h2 class="s-card-title">{{ $t("homeStart.browseTitle") }}</h2>
          <p>{{ $t("homeStart.browseText") }}</p>
          <UiButton icon-right="arrow-right" :to="browseTo">{{ $t("homeStart.browse") }}</UiButton>
        </div>
      </UiCard>
    </div>
  </div>
</template>
<style scoped>
.s-home-start {
  container: s-home-start / inline-size;
  display: grid;
  gap: var(--s-6);
}
.s-home-start__paths {
  display: grid;
  gap: var(--s-4);
  align-items: start;
}
.s-home-start__path {
  display: grid;
  align-content: start;
  gap: var(--s-3);
}
@container s-home-start (width >= 40rem) {
  .s-home-start__paths {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
