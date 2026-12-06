<script setup lang="ts">
import type { QuizDraft, QuizResult } from "../../ui-types/quiz";
import { privateTrackPath } from "../../../shared/locale";
import { publicBlock, type QuizResponse, type ExerciseAssessment } from "@startodel/core";
import type { LinkTarget } from "../../ui-types/nav";
import { lessonLock } from "../../utils/lesson-lock";
const indexTag = useIndexTag();

definePageMeta({ layout: "app" });
const { t, locale } = useI18n();
const route = useRoute();
await rememberReadingLanguageFromQuery(() => refresh());
const lessonId = String(route.params.id);
const trackRef = computed(() =>
  typeof route.query.track === "string" ? route.query.track : undefined,
);
const headers = computed(() => readingHeaders(locale.value, trackRef.value));
const origin = usePublicOrigin();
const url = `/api/lessons/${lessonId}` as const;
const { data, error, refresh } = await useFetch(url, {
  deep: true,
  headers,
  key: () => "lesson:" + lessonId + ":" + (trackRef.value ?? "") + ":" + locale.value,
  transform: ({ lesson, ...details }) => ({
    ...details,
    lesson: { ...lesson, blocks: lesson.blocks.map(publicBlock) },
  }),
});
if (error.value?.statusCode === 404)
  throw createError({ statusCode: 404, message: t("common.error") });
useHead({ title: () => data.value?.lesson.title });
const track = computed(() => {
  const memberships = data.value?.tracks ?? [];
  const ref = route.query.track;
  if (typeof ref === "string") {
    const match =
      memberships.find((item) => item.id === ref.toLowerCase()) ??
      memberships.find((item) => item.slug === ref);
    if (match) return match;
  }
  return memberships[0];
});
const crumbs = computed(() => {
  if (!data.value) return;
  const { topic } = data.value;
  const member = track.value;
  const path = member && privateTrackPath(member.slug);
  return lessonCrumbs(
    { label: topic.title, to: path ? { path, query: { topic: topic.id } } : "/topics/" + topic.id },
    member && { label: member.title, to: privateTrackPath(member.slug) },
  );
});
const lessonLink = (id: string) => ({
  path: "/lessons/" + id,
  query: { track: track.value?.slug },
});
const notice = computed(() => {
  const lesson = data.value?.lesson;
  const member = track.value;
  if (!lesson?.translation) return;
  return translationNotice(
    lesson.translation,
    originalReadingLink(
      lesson.translation,
      lesson.language,
      data.value?.readingLanguage,
      member?.availableLanguages,
      {
        path: "/lessons/" + lesson.id,
        query: { track: member?.slug, language: lesson.language ?? "" },
      },
    ),
  );
});
const dismissed = ref(false);
const opening = ref(false);
const openError = ref(false);
const graph = computed(() => data.value?.graphs.find((item) => item.trackId === track.value?.id));
const lock = computed(() => {
  const details = data.value;
  const member = track.value;
  const current = graph.value;
  if (!details || !member || !current || details.topicComplete || dismissed.value || details.opened)
    return;
  const internal = lessonLock(details.topic.id, current.topics, current.edges, false) ?? [];
  const unmet = [
    ...internal.map((topic) => ({
      ...topic,
      to: { path: privateTrackPath(member.slug), query: { topic: topic.id } },
    })),
    ...current.externalPrerequisites.map((topic) => ({ ...topic, to: "/topics/" + topic.id })),
  ];
  const first = unmet[0];
  if (!first) return;
  return {
    topics: unmet,
    continueTo: first.lessonId ? lessonLink(first.lessonId) : first.to,
    continueTitle: first.title,
    opening: opening.value,
    failed: openError.value,
  };
});
async function openAnyway() {
  const id = data.value?.topic.id;
  if (!id || opening.value) return;
  opening.value = true;
  openError.value = false;
  try {
    await $fetch(`/api/topics/${id}/open`, { method: "POST" });
    dismissed.value = true;
  } catch {
    openError.value = true;
  } finally {
    opening.value = false;
  }
}
const marking = ref(false);
const readError = ref(false);
const localePath = useLocalePath();
const completedHere = ref(false);
const unlocked = ref<string[]>([]);
const completion = computed(() => {
  const details = data.value;
  if (!details?.readAt || !details.topicComplete || (details.next && !completedHere.value)) return;
  const action = graph.value?.nextAction;
  const member = track.value;
  return {
    unlocked: unlocked.value,
    next:
      action?.kind === "lesson"
        ? { label: t("track.continue"), to: lessonLink(action.lessonId) }
        : member
          ? { label: t("next.openTrack"), to: privateTrackPath(member.slug) }
          : { label: t("lesson.toTopic"), to: "/topics/" + details.topic.id },
  };
});
async function read() {
  const details = data.value;
  if (!details || marking.value || details.readAt) return;
  marking.value = true;
  readError.value = false;
  try {
    const before = graph.value;
    await $fetch(`${url}/read`, { method: "POST" });
    await Promise.all([refresh(), refreshDashboard()]);
    const after = graph.value;
    completedHere.value = !!data.value?.topicComplete;
    if (before && after && completedHere.value) {
      const dependents = new Set(
        before.edges.filter((e) => e.from === details.topic.id).map((e) => e.to),
      );
      const blocked = new Set(before.topics.filter((t) => t.blocked).map((t) => t.id));
      unlocked.value = after.topics
        .filter((t) => dependents.has(t.id) && blocked.has(t.id) && !t.blocked)
        .map((t) => t.title);
    }
  } catch {
    readError.value = true;
  } finally {
    marking.value = false;
  }
}
/** Show the completion notice before continuing into another Topic. */
async function advance(to: LinkTarget) {
  await read();
  if (data.value?.readAt && !completion.value) await navigateTo(localePath(to));
}

const answers = reactive<Record<string, QuizDraft[]>>(Object.create(null));
const results = reactive(
  new Map<string, QuizResult>(
    data.value?.quizAttempts.map(({ blockId, correct, total }) => [blockId, { correct, total }]),
  ),
);
const solutions = reactive(new Map<string, string>());
const pending = reactive(new Set<string>());
const failed = reactive(new Set<string>());
const staleQuizzes = reactive(new Set<string>());
const quizErrors = reactive(new Map<string, string>());
function quizFailure(id: string, error: unknown, fallback: string) {
  if (error && typeof error === "object" && "statusCode" in error && error.statusCode === 409) {
    staleQuizzes.add(id);
    quizErrors.set(id, t("quiz.stale"));
  } else quizErrors.set(id, fallback);
}
async function check(id: string, questionIndex: number, response: QuizResponse) {
  quizErrors.delete(id);
  try {
    return await $fetch(`${url}/quiz/${encodeURIComponent(id)}/check`, {
      method: "POST",
      body: { lessonId, blockId: id, revision: data.value!.quizRevision, questionIndex, response },
      headers: headers.value,
    });
  } catch (error) {
    quizFailure(id, error, t("quiz.checkError"));
  }
}
watch(
  () => data.value?.quizRevision,
  () => {
    for (const id of Object.keys(answers)) delete answers[id];
    quizErrors.clear();
    staleQuizzes.clear();
    results.clear();
    for (const { blockId, correct, total } of data.value?.quizAttempts ?? [])
      results.set(blockId, { correct, total });
  },
);
async function submit(id: string) {
  const details = data.value;
  if (!details || pending.has(id) || results.has(id)) return;
  pending.add(id);
  quizErrors.delete(id);
  try {
    const scored = await $fetch(`${url}/quiz/${encodeURIComponent(id)}`, {
      method: "POST",
      body: { answers: answers[id], revision: details.quizRevision },
      headers: headers.value,
    });
    results.set(id, scored);
    details.mastery = Math.max(details.mastery, scored.mastery);
    await Promise.all([refresh(), refreshDashboard()]);
  } catch (error) {
    quizFailure(id, error, t("quiz.error"));
  } finally {
    pending.delete(id);
  }
}
function retry(id: string) {
  results.delete(id);
  delete answers[id];
}
async function reveal(id: string) {
  if (pending.has(id) || solutions.has(id)) return;
  pending.add(id);
  failed.delete(id);
  try {
    const { solution } = await $fetch(`${url}/exercise/${encodeURIComponent(id)}/solution`, {
      headers: headers.value,
    });
    solutions.set(id, solution);
  } catch {
    failed.add(id);
  } finally {
    pending.delete(id);
  }
}
const attempts = computed(() => new Map(data.value?.exerciseAttempts.map((a) => [a.blockId, a])));
const saving = reactive(new Set<string>());
const saveFailed = reactive(new Set<string>());
async function saveExercise(id: string, answer: string) {
  const details = data.value;
  if (!details || saving.has(id)) return;
  saving.add(id);
  saveFailed.delete(id);
  try {
    const attempt = await $fetch(`${url}/exercise/${encodeURIComponent(id)}/attempts`, {
      method: "POST",
      body: { answer },
      headers: headers.value,
    });
    details.exerciseAttempts = [
      ...details.exerciseAttempts.filter((a) => a.blockId !== id),
      attempt,
    ];
    if (details.solutionBlockIds.includes(id)) await reveal(id);
  } catch {
    saveFailed.add(id);
  } finally {
    saving.delete(id);
  }
}
async function assessExercise(id: string, assessment: ExerciseAssessment) {
  const details = data.value;
  const previous = attempts.value.get(id);
  if (!details || !previous || saving.has(id)) return;
  saving.add(id);
  saveFailed.delete(id);
  try {
    const result = await $fetch(
      `${url}/exercise/${encodeURIComponent(id)}/attempts/${previous.id}`,
      {
        method: "PATCH",
        body: { assessment },
        headers: headers.value,
      },
    );
    details.exerciseAttempts = details.exerciseAttempts.map((a) =>
      a.id === previous.id ? result.attempt : a,
    );
    details.mastery = Math.max(details.mastery, result.mastery);
    await Promise.all([refresh(), refreshDashboard()]);
  } catch {
    saveFailed.add(id);
  } finally {
    saving.delete(id);
  }
}
const done = (id: string) => {
  const result = results.get(id);
  return (
    (result &&
      (result.perQuestion ? result.perQuestion.every(Boolean) : result.correct === result.total)) ||
    attempts.value.get(id)?.assessment === "got-it"
  );
};
const neighbour = (lesson: { id: string; title: string } | null | undefined, step: number) =>
  lesson && data.value
    ? {
        label: indexTag("lesson", data.value.lessonOrdinal + step) + " " + lesson.title,
        to: lessonLink(lesson.id),
      }
    : undefined;
const feedback = useLessonFeedback(
  "fork",
  () => (track.value?.isFork ? track.value.id : undefined),
  lessonId,
);
</script>
<template>
  <UiNotice v-if="error" tone="danger" :title="$t('common.error')">
    <template #actions><UiButton @click="refresh()">{{ $t("common.retry") }}</UiButton></template>
  </UiNotice>
  <UiSkeletonList v-else-if="!data" />
  <UiLessonReader
    v-else-if="crumbs"
    :feedback="feedback"
    :lesson-id="data.lesson.id"
    :title="data.lesson.title"
    :crumbs="crumbs"
    :blocks="data.lesson.blocks"
    :terms="data.lesson.terms"
    :done="done"
    :lock="lock"
    :lang="data.lesson.lang"
    :block-lang="data.lesson.blockLanguages"
    :translation="notice"
    :share="data.publicLink && { url: origin + data.publicLink.to, title: data.publicLink.title }"
    @open="openAnyway"
  >
    <template #meta><UiMastery :level="data.mastery" size="sm" /></template>
    <template #quiz="{ block: b }">
      <UiQuiz
        v-if="results.has(b.id)"
        v-model="answers[b.id]"
        :name="b.id"
        :questions="b.questions"
        :result="results.get(b.id)"
        @retry="retry(b.id)"
      />
      <UiQuizSession
        v-else
        :key="data.quizRevision + b.id"
        v-model="answers[b.id]"
        mode="lesson"
        :name="b.id"
        :questions="b.questions"
        :check="(index, response) => check(b.id, index, response)"
        :busy="pending.has(b.id)"
        :disabled="staleQuizzes.has(b.id)"
        :error="quizErrors.get(b.id)"
        @finish="submit(b.id)"
      />
      <UiButton v-if="staleQuizzes.has(b.id)" @click="refresh()">{{ $t("quiz.retry") }}</UiButton>
    </template>
    <template #exercise="{ block: b }">
      <UiExercise
        :lesson-id="data.lesson.id"
        :block-id="b.id"
        can-save
        :kind="b.kind"
        :attempt="attempts.get(b.id)"
        :saving="saving.has(b.id)"
        :has-solution="data.solutionBlockIds.includes(b.id)"
        :prompt="b.prompt"
        :starter-code="b.starterCode"
        :language="b.language"
        :hints="b.hints"
        :solution="solutions.get(b.id)"
        :revealing="pending.has(b.id)"
        :error="
          saveFailed.has(b.id)
            ? $t('exerciseWorkbench.saveError')
            : failed.has(b.id)
              ? $t('lesson.solutionError')
              : undefined
        "
        @save="saveExercise(b.id, $event)"
        @assess="assessExercise(b.id, $event)"
        @reveal="reveal(b.id)"
      />
    </template>
    <template #end>
      <UiLessonEnd
        :read="!!data.readAt"
        :completion="completion"
        :failed="readError"
        :marking="marking"
        :previous="neighbour(data.previous, -1)"
        :next="neighbour(data.next, 1)"
        :topic-to="'/topics/' + data.topic.id"
        @mark="read"
        @advance="advance"
      />
    </template>
  </UiLessonReader>
</template>
