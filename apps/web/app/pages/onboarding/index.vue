<script setup lang="ts">
import { trackReturnTo } from "../../../shared/return-to";
import type { QuestionnaireAnswers } from "../../components/ui/Questionnaire.vue";
definePageMeta({ layout: "focus" });
const route = useRoute();
const localePath = useLocalePath();
const { t } = useI18n();
const account = useMe().value;
const profile = account?.profile;
const edit = Boolean(account?.onboarded);
const returnTo = computed(() => (edit ? undefined : trackReturnTo(route.query.returnTo)));
useHead(() => ({ title: returnTo.value ? t("public.startTrack") : t("onboarding.title") }));
const busy = ref(false);
const message = ref("");
async function submit(answers: QuestionnaireAnswers) {
  if (busy.value) return;
  busy.value = true;
  message.value = "";
  try {
    await $fetch("/api/profile/questionnaire", {
      method: "PUT",
      body: {
        acceptTerms: answers.acceptTerms,
        acceptPrivacy: answers.acceptPrivacy,
        returnTo: returnTo.value,
        stack: answers.stack,
        goals: answers.goals,
        experience: answers.experience,
        ...(answers.notes !== (profile?.notes ?? "") && { notes: answers.notes || null }),
        ...(answers.yearsOfExperience !== (profile?.yearsOfExperience ?? null) && {
          yearsOfExperience: answers.yearsOfExperience,
        }),
      },
    });
    await navigateTo(returnTo.value ?? localePath(edit ? "/settings" : "/onboarding/connect"));
  } catch {
    message.value = t("onboarding.error");
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <UiQuestionnaire
    :initial="profile"
    :busy="busy"
    :error="message"
    :edit="edit"
    :start-track="!!returnTo"
    @submit="submit"
  />
</template>
