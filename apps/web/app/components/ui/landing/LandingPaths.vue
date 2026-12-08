<script setup lang="ts">
defineProps<{ index: number }>();
</script>
<template>
  <UiChapter
    id="paths"
    :index="index"
    :kicker="$t('home.paths.kicker')"
    :title="$t('home.paths.title')"
    :lead="$t('home.paths.lead')"
  >
    <div class="s-home-paths">
      <UiCard variant="live" padding="lg" as="article">
        <div class="s-stack">
          <h3 class="s-subtitle s-home-paths__title">
            <UiIcon name="plug" :size="18" />{{ $t("home.paths.agent") }}
          </h3>
          <UiSteps :label="$t('home.paths.agent')">
            <UiStep :title="$t('home.paths.connect')">
              <ul class="s-cluster s-home-paths__agents" role="list">
                <li>
                  <UiChip>{{ $t("agent.chatgpt") }}</UiChip>
                </li>
                <li>
                  <UiChip>{{ $t("agent.claude") }}</UiChip>
                </li>
                <li>
                  <UiChip>{{ $t("agent.grok") }}</UiChip>
                </li>
                <li>
                  <UiChip>{{ $t("agent.otherHint") }}</UiChip>
                </li>
              </ul>
            </UiStep>
            <UiStep :title="$t('home.paths.ask')" />
            <UiStep :title="$t('home.paths.grill')" />
          </UiSteps>
        </div>
      </UiCard>
      <UiCard padding="lg" as="article">
        <div class="s-stack">
          <h3 class="s-subtitle s-home-paths__title">
            <UiIcon name="track" :size="18" />{{ $t("home.paths.solo") }}
          </h3>
          <UiSteps :label="$t('home.paths.solo')">
            <UiStep :title="$t('home.paths.open')" />
            <UiStep :title="$t('home.paths.start')" />
            <UiStep :title="$t('home.paths.study')" />
          </UiSteps>
        </div>
      </UiCard>
    </div>
  </UiChapter>
</template>
<style scoped>
.s-home-paths {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-5);
}
.s-home-paths__title {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
.s-home-paths__title .s-icon {
  color: var(--s-copper);
}
.s-home-paths__agents {
  gap: var(--s-2);
}
@container s-main (min-width: 52rem) {
  .s-home-paths {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
