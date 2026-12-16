<script setup lang="ts">
import type { StepActions } from "../../ui-types/exercise";
definePageMeta({ layout: "app", key: (route) => route.path });
const { t, locale } = useI18n();
const headers = { "x-startodel-locale": locale.value };
const route = useRoute();
const url = `/api/exercises/${encodeURIComponent(String(route.params.id))}` as const;
const { data, error, refresh } = await useFetch(url, { headers });
if (error.value)
  throw createError({ statusCode: error.value.statusCode, message: t("common.error") });
useHead({ title: () => data.value?.body.title ?? t("block.exercise") });

const actions: StepActions = {
  async hint({ stepId }, tier) {
    try {
      const { hint } = await $fetch(`${url}/hint`, {
        method: "POST",
        headers,
        body: { stepId: stepId ?? undefined, tier },
      });
      return hint.text;
    } catch {
      return;
    }
  },
  async solution({ stepId }) {
    try {
      const { solution, outcome } = await $fetch(`${url}/solution`, {
        method: "POST",
        headers,
        body: { stepId: stepId ?? undefined, confirmed: true },
      });
      data.value = { ...data.value!, outcome };
      return solution;
    } catch {
      return;
    }
  },
  async check({ stepId }, input) {
    try {
      const result = await $fetch(`${url}/check`, {
        method: "POST",
        headers,
        body:
          "attemptId" in input
            ? input
            : { ...input, stepId: stepId ?? undefined, submissionId: crypto.randomUUID() },
      });
      if ("rubric" in result) return result;
      if (result.assessment === "got-it") await refresh();
      return result;
    } catch (error) {
      const failure = error as { status?: number; data?: { data?: { code?: string } } };
      if (failure.status === 409) {
        await refresh();
        return t("trackExercise.closed");
      }
      if (failure.status === 429) return t("run.limited");
      if (failure.status === 400) return t("run.invalid");
      if (failure.data?.data?.code === "runner_busy") return t("run.busy");
      return t("run.unavailable");
    }
  },
  async history(step) {
    try {
      return await $fetch(`${url}/attempts`, {
        headers: step?.stepId ? { "x-startodel-step": step.stepId } : {},
      });
    } catch {
      return;
    }
  },
};
</script>
<template>
  <UiTrackExercise v-if="data" :key="data.hash" v-bind="data" :actions="actions" />
  <UiNotice v-else-if="error" tone="danger" :title="$t('common.error')" />
</template>
