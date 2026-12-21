<script setup lang="ts">
import { createExerciseSubmissions } from "../../utils/exercise-submissions";
import type { StepActions } from "../../ui-types/exercise";
definePageMeta({ layout: "app", key: (route) => route.path });
const { t, locale } = useI18n();
const headers = { "x-startodel-locale": locale.value };
const route = useRoute();
const url = `/api/exercises/${encodeURIComponent(String(route.params.id))}` as const;
const { data, error } = await useFetch(url, { headers });
if (error.value)
  throw createError({ statusCode: error.value.statusCode, message: t("common.error") });
useHead({ title: () => data.value?.body.title ?? t("block.exercise") });

const { user } = useUserSession();
const submissions = createExerciseSubmissions();
const scope = computed(() =>
  JSON.stringify([user.value?.id, data.value?.hash, data.value?.track.language]),
);
watch(scope, () => submissions.clear(), { flush: "sync" });
let mounted = true;
onScopeDispose(() => {
  mounted = false;
});

async function refreshExercise(target: string) {
  if (!mounted || scope.value !== target) return;
  try {
    const updated = await $fetch(url, { headers });
    if (mounted && scope.value === target) data.value = updated;
  } catch {
    // A failed follow-up read must not discard the receipt or the current page.
  }
}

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
    const target = scope.value;
    const delivery =
      "attemptId" in input || "rubric" in input ? undefined : submissions.begin(stepId, input);
    try {
      const result = await $fetch(`${url}/check`, {
        method: "POST",
        headers,
        body:
          delivery?.body ?? ("rubric" in input ? { ...input, stepId: stepId ?? undefined } : input),
      });
      delivery?.settle();
      if ("rubric" in result) return result;
      if (result.assessment === "got-it") await refreshExercise(target);
      return result;
    } catch (error) {
      const failure = error as { status?: number; data?: { data?: { code?: string } } };
      // A transport failure, timeout or server error may follow a committed write.
      if (failure.status && failure.status >= 400 && failure.status < 500 && failure.status !== 408)
        delivery?.settle();
      if (failure.status === 409) {
        await refreshExercise(target);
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
