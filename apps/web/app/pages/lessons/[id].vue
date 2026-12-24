<script setup lang="ts">
import { lessonQuizPassed, type QuizDraft, type QuizResult } from "../../ui-types/quiz";
import { privateTrackPath } from "../../../shared/locale";
import { publicBlock, type QuizResponse } from "@startodel/core";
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
const marking = ref(false);
const readError = ref<"save" | "verify">();
const footer = useTemplateRef("footer");
const receipt = shallowRef<{
  title: string;
  next: { to: ReturnType<typeof lessonEndAction>["to"]; title: string; label: string };
  exercise?: { id: string; title: string };
  quizPending: boolean;
}>();
const readScope = computed(() => [route.params.id, trackRef.value, locale.value]);
let readOperation = 0;
watch(readScope, () => {
  readOperation++;
  marking.value = false;
  readError.value = undefined;
  receipt.value = undefined;
});
onBeforeUnmount(() => readOperation++);

function closeReceipt() {
  receipt.value = undefined;
  void nextTick(() => footer.value?.focusContinuation());
}

// Preserve the visible Lesson if a background or reconciliation request fails.
async function reconcileRead(operation: number) {
  const view = await $fetch(url, { headers: headers.value, retry: 0 });
  if (operation === readOperation)
    data.value = {
      ...view,
      lesson: { ...view.lesson, blocks: view.lesson.blocks.map(publicBlock) },
    };
  return !!view.readAt;
}

async function markRead() {
  const details = data.value;
  const action = endAction.value;
  if (!details || !action || marking.value || details.readAt) return;
  const operation = ++readOperation;
  const verify = readError.value === "verify";
  const member = track.value;
  marking.value = true;
  readError.value = undefined;
  try {
    if (verify) {
      const read = await reconcileRead(operation);
      if (operation === readOperation) {
        if (read) void refreshDashboard();
        else readError.value = "save";
      }
      return;
    }
    const saved = await $fetch(`${url}/read`, {
      method: "POST",
      headers: readingHeaders(locale.value, member?.id),
      retry: 0,
    });
    if (operation !== readOperation) return;
    const current = data.value;
    if (!current || !saved.readAt) throw new Error("Missing Lesson read confirmation");
    current.readAt = saved.readAt;
    current.mastery = Math.max(current.mastery, saved.mastery);
    if (saved.firstRead) {
      // The unread view already computes Next Step with this Lesson's reading
      // credit. A reachable next destination isn't evidence that it just opened.
      const next = details.nextStep;
      const hasNext = next.kind === "study" && next.lessonId !== lessonId;
      const programme = member && !hasNext;
      receipt.value = {
        title: current.lesson.title,
        next: {
          to: action.to,
          title: programme ? member.title : action.title,
          label: programme
            ? t("lesson.completionProgramme")
            : hasNext
              ? t("lesson.completionNext")
              : action.label,
        },
        exercise: saved.exercise,
        quizPending: current.lesson.blocks.some(
          (block) => block.type === "quiz" && !done(block.id),
        ),
      };
    }
    void reconcileRead(operation).catch(() => undefined);
    void refreshDashboard();
  } catch {
    // A lost response might have committed. Verify before permitting another
    // write, and never replay the ceremony based on a later GET.
    if (operation !== readOperation) return;
    if (verify) {
      readError.value = "verify";
      return;
    }
    try {
      const read = await reconcileRead(operation);
      if (operation === readOperation) {
        if (read) void refreshDashboard();
        else readError.value = "save";
      }
    } catch {
      if (operation === readOperation) readError.value = "verify";
    }
  } finally {
    if (operation === readOperation) marking.value = false;
  }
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
const pending = reactive(new Set<string>());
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
const done = (id: string) => {
  const stored = data.value?.quizAttempts.find((attempt) => attempt.blockId === id);
  const result = results.get(id) ?? stored;
  return lessonQuizPassed(result);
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
    feedback-in-end
    :lesson-id="data.lesson.id"
    :title="data.lesson.title"
    :crumbs="crumbs"
    :runner="runner"
    :load-board="loadLessonBoard"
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
    <template #end>
      <UiLessonEnd
        v-if="endAction"
        ref="footer"
        :action="endAction"
        :failed="readError"
        :marking="marking"
        @advance="markRead"
      >
        <template v-if="feedback" #feedback>
          <UiBlockComments :feedback="feedback" :trigger-label="$t('lesson.completionFeedback')" />
        </template>
      </UiLessonEnd>
      <UiLessonCompletion v-if="receipt" v-bind="receipt" @dismiss="closeReceipt" />
    </template>
  </UiLessonReader>
</template>
