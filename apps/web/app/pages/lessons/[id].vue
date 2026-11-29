<script setup lang="ts">
import { privateTrackPath } from "../../../shared/locale";
import { publicBlock } from "@startodel/core";
import type { QuizResult } from "../../components/ui/Quiz.vue";
import type { LinkTarget } from "../../ui-types/nav";
const indexTag = useIndexTag();

definePageMeta({ layout: "app" });
const { t } = useI18n();
const route = useRoute();
const url = `/api/lessons/${String(route.params.id)}` as const;
const { data, error, refresh } = await useFetch(url, {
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
    const { solution } = await $fetch(`${url}/exercise/${encodeURIComponent(id)}/solution`);
    solutions.set(id, solution);
  } catch {
    failed.add(id);
  } finally {
    pending.delete(id);
  }
}
const done = (id: string) => results.get(id)?.perQuestion.every(Boolean) || solutions.has(id);
const neighbour = (lesson: { id: string; title: string } | null | undefined, step: number) =>
  lesson && data.value
    ? {
        label: indexTag("lesson", data.value.lessonOrdinal + step) + " " + lesson.title,
        to: lessonLink(lesson.id),
      }
    : undefined;
</script>
<template>
  <UiNotice v-if="error" tone="danger" :title="$t('common.error')">
    <template #actions><UiButton @click="refresh()">{{ $t("common.retry") }}</UiButton></template>
  </UiNotice>
  <UiSkeletonList v-else-if="!data" />
  <UiLessonReader
    v-else-if="trail"
    :lesson-id="data.lesson.id"
    :title="data.lesson.title"
    :crumbs="trail.crumbs"
    :tag="trail.tag"
    :topic-tag="trail.topicTag"
    :topic-title="data.topic.title"
    :blocks="data.lesson.blocks"
    :done="done"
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
        :prompt="b.prompt"
        :starter-code="b.starterCode"
        :language="b.language"
        :hints="b.hints"
        :solution="solutions.get(b.id)"
        :revealing="pending.has(b.id)"
        :error="failed.has(b.id) ? $t('lesson.solutionError') : undefined"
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
