<script setup lang="ts">
import { privateTrackPath } from "../../../shared/locale";
import { publicBlock, type ExerciseAssessment } from "@startodel/core";
import type { QuizResult } from "../../components/ui/Quiz.vue";
import type { LinkTarget } from "../../ui-types/nav";
import { lessonLock } from "../../utils/lesson-lock";
const indexTag = useIndexTag();

definePageMeta({ layout: "app" });
const { t, locale } = useI18n();
const route = useRoute();
await rememberReadingLanguageFromQuery(() => refresh());
const lessonId = String(route.params.id);
const trackRef = typeof route.query.track === "string" ? route.query.track : undefined;
const headers = readingHeaders(locale.value, trackRef);
const url = `/api/lessons/${lessonId}` as const;
const { data, error, refresh } = await useFetch(url, {
  deep: true,
  headers,
  key: "lesson:" + lessonId + ":" + (trackRef ?? "") + ":" + locale.value,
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
const trail = computed(() => {
  if (!data.value) return;
  const { topic, lessonOrdinal } = data.value;
  const member = track.value;
  const path = member && privateTrackPath(member.slug);
  return lessonTrail(
    indexTag,
    lessonOrdinal,
    { title: topic.title, to: path ? { path, query: { topic: topic.id } } : "/topics/" + topic.id },
    member && {
      title: member.title,
      to: privateTrackPath(member.slug),
      topicOrdinal: member.topicOrdinal,
    },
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
const lock = computed(() => {
  const details = data.value;
  const member = track.value;
  if (!details || !member) return;
  const graph = details.graphs.find((item) => item.trackId === member.id);
  if (!graph) return;
  const unmet = lessonLock(
    details.topic.id,
    graph.topics.map((topic) => ({ ...topic, tag: "" })),
    graph.edges,
    dismissed.value || details.opened,
  );
  const first = unmet?.[0];
  if (!first) return;
  const source = graph.topics.find((topic) => topic.id === first.id);
  const topicTo = (id: string) => ({
    path: privateTrackPath(member.slug),
    query: { topic: id },
  });
  return {
    topics: unmet.map((topic) => ({
      ...topic,
      to: topicTo(topic.id),
      lang: graph.topics.find((item) => item.id === topic.id)?.lang,
    })),
    continueTo: source?.lessonId
      ? { path: "/lessons/" + source.lessonId, query: { track: member.slug } }
      : topicTo(first.id),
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
async function read() {
  const details = data.value;
  if (!details || marking.value || details.readAt) return;
  marking.value = true;
  readError.value = false;
  try {
    const progress = await $fetch(`${url}/read`, { method: "POST" });
    details.readAt = progress.readAt;
    details.mastery = Math.max(details.mastery, progress.mastery);
    await refreshDashboard();
  } catch {
    readError.value = true;
  } finally {
    marking.value = false;
  }
}
/** The main button at the end marks the Lesson read, then leaves. If marking fails it stays. */
async function advance(to: LinkTarget) {
  await read();
  if (data.value?.readAt) await navigateTo(localePath(to));
}

const answers = reactive<Record<string, (number | undefined)[]>>(Object.create(null));
const results = reactive(new Map<string, QuizResult>());
const solutions = reactive(new Map<string, string>());
const pending = reactive(new Set<string>());
const failed = reactive(new Set<string>());
async function submit(id: string) {
  const details = data.value;
  if (!details || pending.has(id) || results.has(id)) return;
  pending.add(id);
  failed.delete(id);
  try {
    const scored = await $fetch(`${url}/quiz/${encodeURIComponent(id)}`, {
      method: "POST",
      body: { answers: answers[id] },
      headers,
    });
    results.set(id, scored);
    details.mastery = Math.max(details.mastery, scored.mastery);
    await refreshDashboard();
  } catch {
    failed.add(id);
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
      headers,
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
      headers,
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
        headers,
      },
    );
    details.exerciseAttempts = details.exerciseAttempts.map((a) =>
      a.id === previous.id ? result.attempt : a,
    );
    details.mastery = Math.max(details.mastery, result.mastery);
    await refreshDashboard();
  } catch {
    saveFailed.add(id);
  } finally {
    saving.delete(id);
  }
}
const done = (id: string) =>
  results.get(id)?.perQuestion.every(Boolean) || attempts.value.get(id)?.assessment === "got-it";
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
    v-else-if="trail"
    :feedback="feedback"
    :lesson-id="data.lesson.id"
    :title="data.lesson.title"
    :crumbs="trail.crumbs"
    :tag="trail.tag"
    :topic-tag="trail.topicTag"
    :topic-title="data.topic.title"
    :blocks="data.lesson.blocks"
    :done="done"
    :lock="lock"
    :lang="data.lesson.lang"
    :block-lang="data.lesson.blockLanguages"
    :translation="notice"
    @open="openAnyway"
  >
    <template #meta><UiMastery :level="data.mastery" show="full" /></template>
    <template #quiz="{ block: b }">
      <UiQuiz
        v-model="answers[b.id]"
        :name="b.id"
        :questions="b.questions"
        :result="results.get(b.id)"
        :busy="pending.has(b.id)"
        :error="failed.has(b.id) ? $t('quiz.error') : undefined"
        @submit="submit(b.id)"
        @retry="retry(b.id)"
      />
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
