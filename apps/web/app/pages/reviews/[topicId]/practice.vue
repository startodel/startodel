<script setup lang="ts">
import type { QuizResponse } from "@startodel/core";
import type { PracticeQuestion, PracticeRepeat } from "../../../utils/practice-quiz";
import type { QuizDraft } from "../../../ui-types/quiz";
definePageMeta({ layout: "app" });
const { t, locale } = useI18n();
const route = useRoute();
await rememberReadingLanguageFromQuery(() => refresh());
const id = String(route.params.topicId);
const trackRef = typeof route.query.track === "string" ? route.query.track : undefined;
const url = `/api/reviews/${id}/practice` as const;
const { data, error, refresh } = await useFetch(url, {
  headers: readingHeaders(locale.value, trackRef),
  key: "practice:" + id + ":" + (trackRef ?? "") + ":" + locale.value,
});
const { data: schedule, refresh: refreshSchedule } = await useReviewQueue();
const { boxes } = useReviewSchedule(() => schedule.value);
const item = computed(() =>
  [...(schedule.value?.due ?? []), ...(schedule.value?.upcoming ?? [])].find(
    (r) => r.topicId === id,
  ),
);
if (error.value?.statusCode === 404)
  throw createError({
    statusCode: error.value.statusCode,
    message: t("common.error"),
  });
useHead({ title: t("review.practice") });
const answers = ref<QuizDraft[]>([]);
const busy = ref(false);
const message = ref("");
const stale = ref(false);
const reloading = ref(false);
function failed(error: unknown) {
  const failure = practiceFailure(
    error && typeof error === "object" && "statusCode" in error ? error.statusCode : undefined,
    t,
  );
  stale.value = failure.stale;
  message.value = failure.message;
}
async function check(q: PracticeQuestion, response: QuizResponse) {
  message.value = "";
  try {
    return await $fetch(`/api/reviews/${id}/practice/check`, {
      method: "POST",
      body: {
        revision: data.value!.revision,
        lessonId: q.lessonId,
        blockId: q.blockId,
        questionIndex: q.index,
        response,
      },
      headers: readingHeaders(locale.value, trackRef),
    });
  } catch (error) {
    failed(error);
  }
}
let pending: { signature: string; id: string } | undefined;
async function send(quiz: NonNullable<typeof data.value>, repeats: PracticeRepeat[]) {
  const body = {
    revision: quiz.revision,
    answers: practiceSubmissions(quiz.questions, answers.value, repeats),
  };
  const signature = JSON.stringify([locale.value, trackRef, body]);
  if (pending?.signature !== signature) pending = { signature, id: crypto.randomUUID() };
  return $fetch(url, {
    method: "POST",
    body: { ...body, submissionId: pending.id },
    headers: readingHeaders(locale.value, trackRef),
  });
}
const result = ref<Awaited<ReturnType<typeof send>>>();
async function submit(repeats: PracticeRepeat[]) {
  if (!data.value || stale.value || busy.value || result.value) return;
  busy.value = true;
  message.value = "";
  try {
    result.value = await send(data.value, repeats);
    pending = undefined;
    await Promise.all([refreshSchedule(), refreshDashboard()]);
  } catch (error) {
    failed(error);
  } finally {
    busy.value = false;
  }
}
async function reload() {
  if (reloading.value) return;
  reloading.value = true;
  try {
    await refresh();
    pending = undefined;
    result.value = undefined;
    answers.value = [];
    message.value = "";
    stale.value = false;
  } finally {
    reloading.value = false;
  }
}

const notice = computed(() => {
  const quiz = data.value;
  if (!quiz?.translation || !quiz.track) return translationNotice(quiz?.translation);
  return translationNotice(
    quiz.translation,
    originalReadingLink(
      quiz.translation,
      quiz.language,
      quiz.readingLanguage,
      quiz.track.availableLanguages,
      {
        path: "/reviews/" + id + "/practice",
        query: { track: quiz.track.slug, language: quiz.language },
      },
    ),
  );
});
</script>
<template>
  <UiPractice
    :title="data?.title"
    :question-count="data?.questions.length"
    :item="item"
    :loading="!data || reloading"
    :load-failed="!!error"
    :lang="data?.lang"
    :translation="notice"
    :outcome="result"
    :boxes="schedule ? boxes : undefined"
    :failure="message"
    :stale="stale"
    @reload="reload"
  >
    <UiPracticeQuiz
      v-if="data"
      :key="data.revision"
      v-model="answers"
      :questions="data.questions"
      :results="result?.results"
      :check="check"
      :busy="busy"
      :disabled="stale"
      @finish="submit"
      @retry="reload"
    >
      <template #result
        ><UiButton to="/reviews" icon="arrow-left">{{ $t("review.return") }}</UiButton></template
      >
    </UiPracticeQuiz>
  </UiPractice>
</template>
