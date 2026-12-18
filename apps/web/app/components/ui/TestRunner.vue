<script setup lang="ts">
import type { ExerciseReport } from "@startodel/core";
const props = defineProps<{
  running?: boolean;
  emphasizeFailures?: boolean;
  checks?: { title: string }[];
  report?: ExerciseReport;
}>();
const { t } = useI18n();
// Only the server knows whether all Checks passed, including hidden ones.
const status = computed(() =>
  props.running ? "running" : (props.report?.runResults.status ?? "idle"),
);
const words = computed(() => ({
  idle: t("testRunner.label"),
  running: t("testRunner.running"),
  pass: t("exercisePractice.solved"),
  fail: t("exercisePractice.unsolved"),
  error: t("testRunner.error"),
}));
const tests = computed(
  () =>
    props.report?.runResults.tests.map((test) => {
      // The Runner formats assertions as a single diagnostic. Keep ambiguous
      // messages intact, including values containing the separator.
      const parts =
        test.status === "fail" && test.message.startsWith("Expected ")
          ? test.message.slice("Expected ".length).split(", actual ")
          : [];
      return { ...test, difference: parts.length === 2 ? parts : undefined };
    }) ?? [],
);
</script>
<template>
  <section
    class="s-runner"
    :class="['is-' + status, { 's-runner--emphasis': emphasizeFailures }]"
    :aria-label="t('testRunner.label')"
  >
    <header class="s-runner__head">
      <p class="s-runner__status" role="status">
        <UiPending v-if="running" />
        <UiIcon
          v-else-if="status === 'error' || (emphasizeFailures && status === 'fail')"
          name="alert"
        />
        <UiIcon v-else :name="status === 'pass' ? 'check' : status === 'idle' ? 'list' : 'pad'" />
        <span>{{ words[status] }}</span>
      </p>
    </header>
    <ol v-if="report">
      <li v-for="(test, i) in tests" :key="i" class="s-runner__test">
        <div class="s-runner__line">
          <span>{{ test.name }}</span>
          <UiBadge
            :tone="test.status === 'pass' ? 'sage' : emphasizeFailures ? 'oxide' : 'neutral'"
            :icon="test.status === 'pass' ? 'check' : test.status === 'error' ? 'alert' : 'x'"
          >
            {{
              test.status === "pass"
                ? t("testRunner.passed")
                : test.status === "error"
                  ? t("testRunner.checkError")
                  : t("testRunner.failed")
            }}
          </UiBadge>
        </div>
        <dl v-if="test.difference" class="s-runner__difference">
          <div>
            <dt class="s-label">{{ t("testRunner.expected") }}</dt>
            <dd>{{ test.difference[0] }}</dd>
          </div>
          <div>
            <dt class="s-label">{{ t("testRunner.actual") }}</dt>
            <dd>{{ test.difference[1] }}</dd>
          </div>
        </dl>
        <pre v-else-if="test.message" class="s-runner__output">{{ test.message }}</pre>
        <div v-if="test.output">
          <p class="s-label">{{ t("testRunner.output") }}</p>
          <pre class="s-runner__output">{{ test.output }}</pre>
        </div>
      </li>
      <li v-for="(check, i) in report.hiddenChecks" :key="'hidden' + i" class="s-runner__test">
        <div class="s-runner__line"><UiIcon name="lock" :size="14" />{{ check.title }}</div>
        <p v-if="check.onFail" class="s-muted">{{ check.onFail }}</p>
      </li>
    </ol>
    <ol v-else>
      <li v-for="(check, i) in checks" :key="i" class="s-runner__test">{{ check.title }}</li>
    </ol>
  </section>
</template>
<style scoped>
.s-runner {
  min-width: 0;
  overflow-wrap: anywhere;
  border: 1px solid var(--s-line);
  border-radius: var(--s-radius-sm);
  background: var(--s-surface);
  color: var(--s-ink);
}
.s-runner__head {
  display: flex;
  padding: var(--s-3);
}
.s-runner__status {
  display: flex;
  align-items: center;
  gap: var(--s-2);
  color: var(--s-muted);
  font: 600 var(--s-text-xs) / 1.4 var(--s-font-mono);
}
.s-runner.is-pass .s-runner__status {
  color: var(--s-sage);
}
.s-runner.is-error .s-runner__status {
  color: var(--s-oxide);
}
.s-runner__test {
  display: grid;
  gap: var(--s-2);
  grid-template-columns: minmax(0, 1fr);
  border-top: 1px solid var(--s-line);
  padding: var(--s-3);
  font-size: var(--s-text-sm);
}
.s-runner__line {
  display: flex;
  align-items: center;
  gap: var(--s-2);
}
.s-runner__line > span:first-child {
  flex: 1;
}
.s-runner__difference {
  display: grid;
  gap: var(--s-2);
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.s-runner__output,
.s-runner__difference dd {
  margin-top: var(--s-1);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  padding: var(--s-2) var(--s-3);
  border-radius: var(--s-radius-xs);
  background: var(--s-code-bg);
  color: var(--s-ink);
  font: 400 var(--s-text-xs) / 1.6 var(--s-font-mono);
  tab-size: 2;
}
.s-runner--emphasis .s-runner__head {
  padding: 0.875rem var(--s-4);
}
.s-runner--emphasis .s-runner__test {
  padding-inline: var(--s-4);
  font-size: 0.875rem;
  line-height: 1.6;
}
.s-runner--emphasis.is-fail .s-runner__status {
  color: var(--s-oxide);
}
.s-runner--emphasis .s-runner__test:has(.s-badge--oxide) {
  background: var(--s-bg);
}
.s-runner--emphasis .s-runner__difference {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s-2) var(--s-4);
}
.s-runner--emphasis .s-runner__difference > div {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--s-1);
  max-width: 100%;
}
.s-runner--emphasis .s-runner__difference dd {
  background: transparent;
  font-weight: 600;
  margin: 0;
  padding: 0;
}
</style>
