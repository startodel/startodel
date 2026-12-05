<script setup lang="ts">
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
async function send(quiz: NonNullable<typeof data.value>) {
  return $fetch(url, {
    method: "POST",
    body: { revision: quiz.revision, answers: practiceSubmissions(quiz.questions, answers.value) },
    headers: readingHeaders(locale.value, trackRef),
  });
}
const result = ref<Awaited<ReturnType<typeof send>>>();
async function submit() {
  if (
    !data.value ||
    stale.value ||
    busy.value ||
    result.value ||
    data.value.questions.some(
      (_, i) => answers.value[i]?.choice === undefined && !answers.value[i]?.unknown,
    )
  )
    return;
  busy.value = true;
  message.value = "";
  try {
    result.value = await send(data.value);
    await Promise.all([refreshSchedule(), refreshDashboard()]);
  } catch (error) {
    const failure = practiceFailure(
      error && typeof error === "object" && "statusCode" in error ? error.statusCode : undefined,
      t,
    );
    stale.value = failure.stale;
    message.value = failure.message;
  } finally {
    busy.value = false;
  }
}
async function reload() {
  result.value = undefined;
  answers.value = [];
  message.value = "";
  stale.value = false;
  busy.value = true;
  try {
    await refresh();
  } finally {
    busy.value = false;
  }
}

const quiz = computed(() => practiceQuizProps(data.value?.questions ?? [], result.value?.results));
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
    :loading="!data"
    :load-failed="!!error"
    :lang="data?.lang"
    :translation="notice"
    :outcome="result"
    :boxes="schedule ? boxes : undefined"
    :failure="message"
    :stale="stale"
    @reload="reload"
  >
    <UiQuiz
      v-model="answers"
      name="practice"
      v-bind="quiz"
      :busy="busy"
      :disabled="stale"
      :submit-label="$t('review.submit')"
      @submit="submit"
      @retry="reload"
    >
      <template #result
        ><UiButton to="/reviews" icon="arrow-left">{{ $t("review.return") }}</UiButton></template
      >
    </UiQuiz>
  </UiPractice>
</template>
