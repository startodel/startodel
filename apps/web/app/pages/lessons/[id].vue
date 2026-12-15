<script setup lang="ts">
import type { ExerciseActions, StepState } from "../../ui-types/exercise";
import { lessonQuizPassed, type QuizDraft, type QuizResult } from "../../ui-types/quiz";
import { privateTrackPath } from "../../../shared/locale";
import { publicBlock, type QuizResponse, type ExerciseAssessment } from "@startodel/core";
import { lessonEndAction } from "../../ui-types/lesson";
import { lessonLock } from "../../utils/lesson-lock";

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
refreshWhenTimeZoneArrives(() => refresh());
const runner = useLessonRunner(lessonId, () => !!data.value?.runnerAvailable);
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
const study = computed(() => {
  if (!data.value || !track.value || !graph.value) return;
  return {
    slug: track.value.slug,
    title: track.value.title,
    programme: data.value.programme,
    lessonId: data.value.lesson.id,
    lessonTo: lessonLink,
    current: data.value.topic.id,
    mastery: data.value.mastery,
    topics: graph.value.topics,
    edges: graph.value.edges,
  };
});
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
const marking = ref<"next" | "review">();
const readError = ref(false);
const localePath = useLocalePath();
const unlocked = ref<string[]>([]);
async function advance(target: "next" | "review") {
  const details = data.value;
  if (!details || marking.value || details.readAt) return;
  marking.value = target;
  readError.value = false;
  try {
    const before = graph.value;
    await $fetch(`${url}/read`, { method: "POST" });
    void refreshDashboard();
    await refresh();
    const after = graph.value;
    if (error.value || !data.value?.readAt) throw new Error("Lesson progress was not refreshed");
    if (before && after) {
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
    marking.value = undefined;
  }
  const action = endAction.value;
  if (!readError.value && action && !action.marks)
    await navigateTo(
      localePath(target === "review" && action.review?.to ? action.review.to : action.to),
    );
}

function draftsFromAttempt(attempt: {
  answers?: (number | null)[];
  questionResults?: { confidence?: QuizDraft["confidence"] }[];
}) {
  return attempt.answers?.map((choice, i) => {
    const confidence = attempt.questionResults?.[i]?.confidence;
    return choice === null
      ? { unknown: true as const }
      : { choice, ...(confidence && { confidence }) };
  });
}

function loadAttempts(attempts: NonNullable<typeof data.value>["quizAttempts"] = []) {
  const next = new Map<string, QuizResult & { lastAnswered?: number }>();
  const drafts: Record<string, QuizDraft[]> = Object.create(null);
  for (const attempt of attempts) {
    next.set(attempt.blockId, attempt);
    const loaded = draftsFromAttempt(attempt);
    if (loaded) drafts[attempt.blockId] = loaded;
  }
  return { next, drafts };
}

const loadedAttempts = loadAttempts(data.value?.quizAttempts);
const answers = reactive<Record<string, QuizDraft[]>>(loadedAttempts.drafts);
const submissionIds = new Map<string, string>();
const results = reactive(loadedAttempts.next);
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
    submissionIds.clear();
    quizErrors.clear();
    staleQuizzes.clear();
    results.clear();
    const loaded = loadAttempts(data.value?.quizAttempts ?? []);
    for (const [id, result] of loaded.next) results.set(id, result);
    Object.assign(answers, loaded.drafts);
  },
);
async function submit(id: string, lastAnswered: number) {
  const details = data.value;
  if (!details || pending.has(id) || results.has(id)) return;
  pending.add(id);
  quizErrors.delete(id);
  try {
    const submissionId = submissionIds.get(id) ?? crypto.randomUUID();
    submissionIds.set(id, submissionId);
    const scored = await $fetch(`${url}/quiz/${encodeURIComponent(id)}`, {
      method: "POST",
      body: { answers: answers[id], revision: details.quizRevision, submissionId },
      headers: headers.value,
    });
    results.set(id, { ...scored, lastAnswered });
    details.mastery = Math.max(details.mastery, scored.mastery);
    await Promise.all([refresh(), refreshDashboard()]);
  } catch (error) {
    quizFailure(id, error, t("quiz.error"));
  } finally {
    pending.delete(id);
  }
}
function retry(id: string) {
  submissionIds.delete(id);
  results.delete(id);
  delete answers[id];
}
async function reveal(id: string) {
  if (pending.has(id) || solutions.has(id)) return;
  pending.add(id);
  failed.delete(id);
  try {
    const result = await $fetch(`${url}/exercise/${encodeURIComponent(id)}/solution`, {
      headers: headers.value,
    });
    if ("solution" in result && typeof result.solution === "string")
      solutions.set(id, result.solution);
  } catch {
    failed.add(id);
  } finally {
    pending.delete(id);
  }
}
const attempts = computed(() => new Map(data.value?.exerciseAttempts.map((a) => [a.blockId, a])));
const practice = computed(
  () => new Map(data.value?.exercisePractice.map((step) => [step.blockId, step])),
);
function exerciseActions(id: string): ExerciseActions {
  const base = `${url}/exercise/${encodeURIComponent(id)}` as const;
  const stepHeaders = ({ stepId }: StepState) => ({
    ...headers.value,
    ...(stepId && { "x-startodel-step": stepId }),
  });
  const queued = (step: StepState) => {
    step.queued = true;
    void refreshDashboard();
  };
  return {
    async defer(action, step) {
      try {
        await $fetch(`${base}/practice`, {
          method: "POST",
          body: { action, stepId: step.stepId ?? undefined },
        });
        queued(step);
        return true;
      } catch {
        return false;
      }
    },
    async hint(step, tier) {
      try {
        const result = await $fetch(`${base}/solution`, {
          headers: { ...stepHeaders(step), "x-startodel-hint": tier },
        });
        if ("hint" in result) return result.hint.text;
      } catch {
        return;
      }
    },
    async solution(step) {
      try {
        const result = await $fetch(`${base}/solution`, { headers: stepHeaders(step) });
        if ("solution" in result && typeof result.solution === "object") {
          queued(step);
          return result.solution;
        }
      } catch {
        return;
      }
    },
    async check(step, input) {
      try {
        const result = await $fetch(`${base}/check`, {
          method: "POST",
          headers: headers.value,
          body: { stepId: step.stepId ?? undefined, ...input, submissionId: crypto.randomUUID() },
        });
        if ("rubric" in result) return result;
        if (result.versionStatus !== "current") return t("exerciseWorkbench.outdated");
        if (result.assessment) {
          step.solved = result.assessment === "got-it";
          queued(step);
        }
        return result;
      } catch (error) {
        const failure = error as { status?: number; data?: { data?: { code?: string } } };
        if (failure.status === 429) return t("run.limited");
        if (failure.status === 400) return t("run.invalid");
        if (failure.data?.data?.code === "runner_busy") return t("run.busy");
        return t("run.unavailable");
      }
    },
    async review(attemptId, reviewNote) {
      try {
        return await $fetch(`${base}/attempts/${attemptId}/review-note`, {
          method: "PUT",
          body: { reviewNote },
        });
      } catch {
        return;
      }
    },
    async history(step) {
      try {
        const entries = await $fetch(`${base}/attempts`, {
          headers: step ? stepHeaders(step) : headers.value,
        });
        return step ? entries.filter((entry) => entry.stepId === step.stepId) : entries;
      } catch {
        return;
      }
    },
  };
}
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
    await Promise.all([refresh(), refreshDashboard()]);
  } catch {
    saveFailed.add(id);
  } finally {
    saving.delete(id);
  }
}
const done = (id: string) => {
  const exercise = practice.value.get(id);
  if (exercise) return exercise.steps.every((step) => step.solved);
  const stored = data.value?.quizAttempts.find((attempt) => attempt.blockId === id);
  const result = results.get(id) ?? stored;
  return lessonQuizPassed(result) || attempts.value.get(id)?.assessment === "got-it";
};
const endAction = computed(() => {
  const details = data.value;
  if (!details) return;
  return lessonEndAction(
    {
      lessonId,
      topic: details.topic,
      track: track.value,
      step: details.nextStep,
      secondaryReview: details.secondaryReview,
      read: !!details.readAt,
      topicComplete: details.topicComplete,
      quizPending: details.lesson.blocks.some((block) => block.type === "quiz" && !done(block.id)),
    },
    t,
  );
});
const feedback = useLessonFeedback(
  "workspace",
  () => (track.value?.enrolled ? track.value.id : undefined),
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
    :mastery="data.mastery"
    :study="study"
    :feedback="feedback"
    :lesson-id="data.lesson.id"
    :title="data.lesson.title"
    :crumbs="crumbs"
    :runner="runner"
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
    <template #quiz="{ block: b }">
      <UiLessonQuizResult
        v-if="results.has(b.id)"
        :answers="answers[b.id]"
        :questions="b.questions"
        :result="results.get(b.id)!"
        :disabled="pending.has(b.id)"
        :last-answered="results.get(b.id)?.lastAnswered"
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
        @finish="(_, index) => submit(b.id, index)"
      />
      <UiButton v-if="staleQuizzes.has(b.id)" @click="refresh()">{{ $t("quiz.retry") }}</UiButton>
    </template>
    <template #exercise-v2="{ block: b }">
      <UiExerciseAnnouncement
        :exercise="b"
        :lang="data.lesson.blockLanguages[b.id]"
        :key="practice.get(b.id)!.hash"
        :lesson-id="lessonId"
        :practice="practice.get(b.id)!"
        :actions="exerciseActions(b.id)"
      />
    </template>
    <template #exercise="{ block: b }">
      <UiExercise
        :lesson-id="data.lesson.id"
        :block-id="b.id"
        can-save
        :kind="b.kind"
        :attempt="attempts.get(b.id)"
        :actions="exerciseActions(b.id)"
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
        v-if="endAction"
        :action="endAction"
        :unlocked="unlocked"
        :failed="readError"
        :marking="marking"
        @advance="advance"
      />
    </template>
  </UiLessonReader>
</template>
