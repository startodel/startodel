<script setup lang="ts">
import type { LessonOutput } from "../../composables/useLessonRunner";
const props = defineProps<{ result: LessonOutput }>();
const { t } = useI18n();
const label = computed(() => {
  switch (props.result.status) {
    case "ok":
      return t("run.finished");
    case "timeout":
      return t("run.timeout");
    case "memory_limit":
      return t("run.memory");
    case "output_limit":
      return t("run.outputLimit");
    case "error":
      return t("run.error");
  }
});
</script>
<template>
  <div class="s-output">
    <span class="s-eyebrow">{{ $t("run.output") }}</span>
    <div class="s-cluster s-output__summary">
      <UiBadge
        :icon="result.status === 'ok' ? 'check' : result.status === 'timeout' ? 'clock' : 'alert'"
        :tone="result.status === 'ok' ? 'stone' : 'ochre'"
        >{{ label }}</UiBadge
      >
      <span v-if="result.exitCode !== null" class="s-label">{{
        $t("run.exit", { code: result.exitCode })
      }}</span>
      <span v-if="result.signal" class="s-label">{{ result.signal }}</span>
      <span class="s-label">{{ $t("run.elapsed", { time: $n(result.time.wall) }) }}</span>
    </div>
    <div class="s-output__comparison">
      <slot />
      <div class="s-output__streams">
        <div v-for="stream in ['stdout', 'stderr'] as const" :key="stream" class="s-output__stream">
          <span class="s-eyebrow">{{ stream }}</span>
          <span v-if="result[`${stream}Truncated`]" class="s-label">{{ $t("run.truncated") }}</span>
          <pre v-if="result[stream]" tabindex="0">{{ result[stream] }}</pre>
          <span v-else class="s-label">{{ $t("run.empty") }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
<style scoped>
.s-output {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s-3);
  overflow-wrap: anywhere;
}
.s-output__summary {
  gap: var(--s-2) var(--s-3);
}
.s-output .s-label {
  font-weight: 400;
}
.s-output__summary .s-label + .s-label {
  border-left: 1px solid var(--s-divider);
  padding-left: var(--s-3);
}
.s-output__comparison {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  gap: var(--s-3);
}
.s-output__streams {
  min-width: 0;
  display: grid;
  align-content: start;
  gap: var(--s-3);
  padding: var(--s-4);
  border-radius: var(--s-radius-sm);
  background: var(--s-code-bg);
}
.s-output__stream {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--s-1) var(--s-3);
}
.s-output__stream pre {
  min-width: 0;
  max-height: 16rem;
  overflow: auto;
  white-space: pre-wrap;
  font: 500 var(--s-text-md) / 1.5 var(--s-font-mono);
}
@container (max-width: 34rem) {
  .s-output,
  .s-output__comparison,
  .s-output__streams {
    gap: var(--s-2);
  }
  .s-output__streams {
    padding: var(--s-3);
  }
}
</style>
