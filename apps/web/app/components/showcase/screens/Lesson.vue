<script setup lang="ts">
import { checkQuizResponse, quizAnswerFeedback } from "@startodel/core";
import { lessonQuizPassed, type QuizDraft, type QuizResult } from "../../../ui-types/quiz";
import { useSampleFlags } from "../sample-flags";
import type { PublicBlock, QuizResponse } from "@startodel/core";
import {
  sampleLesson,
  sampleExerciseV2,
  useSampleExercisePractice,
  sampleBoardTopics,
  sampleProgramme,
  sampleEdges,
  sampleLessonQuestions,
  useSampleLessonEnd,
  sampleTrack,
  sampleUser,
  screenPath,
  type SampleBlock,
} from "../sample";
const { feedback } = useSampleFlags();
const end = useSampleLessonEnd();
const localePath = useLocalePath();
const props = defineProps<{ state?: string }>();
const lesson = sampleLesson;
const topics = sampleBoardTopics(useIndexTag());
const publicUrl = usePublicOrigin().value + useLocalePath()(screenPath("lesson") + "?state=public");
const translated = computed(() => props.state === "stale");
const untranslated = computed(() => props.state === "untranslated");
const blocks: PublicBlock[] = [...lesson.blocks, sampleExerciseV2];
const { queued, defer } = useSampleExercisePractice(props.state === "answered");
const quiz = lesson.blocks.find((b) => b.type === "quiz") as Extract<SampleBlock, { type: "quiz" }>;
const exercise = lesson.blocks.find((b) => b.type === "exercise") as Extract<
  SampleBlock,
  { type: "exercise" }
>;
const parentScreen = screenPath(props.state === "public" ? "public-track" : "track");
const crumbs = lessonCrumbs(
  {
    label: lesson.topic.title,
    to:
      props.state === "public"
        ? { path: parentScreen, hash: "#topic-" + lesson.topic.id }
        : { path: parentScreen, query: { state: "topic" } },
  },
  { label: sampleTrack.title, to: parentScreen },
);

const answers = ref<QuizDraft[]>(
  props.state === "answered"
    ? [{ choice: quiz.questions[0]!.correct, confidence: "unsure" }, { unknown: true }]
    : [],
);
const result = ref<QuizResult>();
const busy = ref(false);
function check(index: number, response: QuizResponse) {
  return Promise.resolve(checkQuizResponse(sampleLessonQuestions[index], response));
}
function judge() {
  result.value = {
    perQuestion: quiz.questions.map((q, i) =>
      answers.value[i]?.unknown ? null : answers.value[i]?.choice === q.correct,
    ),
    feedback: sampleLessonQuestions.map((q, i) =>
      quizAnswerFeedback(q, answers.value[i]?.choice ?? null),
    ),
  };
}
if (props.state === "answered") judge();
function submit() {
  busy.value = true;
  setTimeout(() => {
    judge();
    busy.value = false;
  }, 600);
}
const quizPassed = computed(() => lessonQuizPassed(result.value));

const study = computed(() => ({
  slug: "node",
  title: sampleTrack.title,
  programme: sampleProgramme,
  lessonId: sampleProgramme.find(
    (item) => item.topicId === lesson.topic.id && item.title === lesson.title,
  )?.id,
  lessonTo: () => screenPath("lesson"),
  current: lesson.topic.id,
  mastery: quizPassed.value ? 2 : lesson.topic.level,
  topics,
  edges: sampleEdges,
}));
const attempt = ref<import("../../ui/Exercise.vue").SavedExerciseAnswer>();
if (props.state === "answered") {
  attempt.value = {
    answer: `export function measureLag(intervalMs, report) {
  let due = performance.now() + intervalMs;
  return setInterval(() => {
    report(performance.now() - due);
    due = performance.now() + intervalMs;
  }, intervalMs);
}`,
    assessment: "partly",
    feedback: exercise.hints[1]!,
    versionStatus: "outdated",
    createdAt: "2026-12-03T11:00:00Z",
  };
}
function saveAnswer(answer: string) {
  attempt.value = {
    answer,
    assessment: null,
    feedback: null,
    versionStatus: "current",
    createdAt: new Date().toISOString(),
  };
}
const solution = ref<string>();
const revealing = ref(false);
function reveal() {
  revealing.value = true;
  setTimeout(() => {
    solution.value = exercise.solution;
    revealing.value = false;
  }, 500);
}
const done = (id: string) =>
  id === quiz.id ? quizPassed.value : id === exercise.id ? !!solution.value : undefined;
const read = ref(props.state === "answered");
function advance(target: "next" | "review") {
  read.value = true;
  return navigateTo(localePath(screenPath(target === "review" ? "reviews" : "track")));
}
const dismissed = ref(false);
const lock = computed(() =>
  props.state === "blocked" && !dismissed.value
    ? {
        topics: [
          {
            id: "t09",
            title: "Memory leaks and heap snapshots",
            to: { path: screenPath("track"), query: { topic: "t09" } },
          },
          {
            id: "t07",
            title: "Worker threads",
            to: { path: screenPath("track"), query: { topic: "t07" } },
          },
        ],
        continueTo: { path: screenPath("track"), query: { topic: "t09" } },
        continueTitle: "Memory leaks and heap snapshots",
      }
    : undefined,
);
</script>
<template>
  <ShowcaseSite v-if="state === 'public'">
    <UiLessonReader
      :feedback="feedback"
      page
      :public-url="publicUrl"
      :lesson-id="lesson.id"
      :title="lesson.title"
      :crumbs="crumbs"
      :blocks="blocks"
      :terms="lesson.terms"
      :languages="[
        { code: 'en', to: screenPath('lesson') + '?state=public', locale: 'en' },
        { code: 'ru', to: screenPath('lesson') + '?state=public', locale: 'ru' },
      ]"
      reading-language="ru"
      :translation="{ status: 'missing' }"
    >
      <template #meta>
        <NuxtLinkLocale :to="screenPath('public-profile')">{{
          "@" + sampleUser.login
        }}</NuxtLinkLocale>
      </template>
      <template #end>
        <UiPublicLessonEnd
          :track-title="sampleTrack.title"
          :track-to="screenPath('public-track')"
          :start-to="screenPath('signin')"
          :share-url="publicUrl"
          :share-title="lesson.title"
          :share-text="$t('public.lessonShareText', { track: sampleTrack.title })"
        />
      </template>
    </UiLessonReader>
  </ShowcaseSite>
  <ShowcaseApp v-else current-track="node">
    <UiLessonReader
      :mastery="quizPassed ? 2 : lesson.topic.level"
      :study="study"
      :lesson-id="lesson.id"
      :title="translated ? 'Цикл событий' : lesson.title"
      :crumbs="crumbs"
      :blocks="blocks"
      :terms="lesson.terms"
      :done="done"
      :lock="lock"
      :lang="translated ? 'ru' : untranslated ? 'en' : undefined"
      :translation="
        translated
          ? {
              status: 'stale',
              originalTo: { path: screenPath('lesson'), query: { state: 'reading' } },
            }
          : untranslated
            ? { status: 'missing' }
            : undefined
      "
      :share="{ url: publicUrl, title: lesson.title }"
      @open="dismissed = true"
    >
      <template #quiz="{ block: b }">
        <UiLessonQuizResult
          v-if="result"
          :answers="answers"
          :questions="b.questions"
          :result="result"
          @retry="((result = undefined), (answers = []))"
        />
        <UiQuizSession
          v-else
          mode="lesson"
          v-model="answers"
          :name="b.id"
          :questions="b.questions"
          :busy="busy"
          :check="check"
          @finish="submit"
        />
      </template>
      <template #exercise-v2="{ block: b }">
        <UiExerciseAnnouncement :exercise="b" :queued="queued" :defer="defer" />
      </template>
      <template #exercise="{ block: b }">
        <UiExercise
          :lesson-id="lesson.id"
          :block-id="b.id"
          :prompt="b.prompt"
          :hints="b.hints"
          can-save
          has-solution
          :attempt="attempt"
          @save="saveAnswer($event)"
          @assess="attempt && (attempt.assessment = $event)"
          :solution="solution"
          :revealing="revealing"
          @reveal="reveal"
        />
      </template>
      <template #end>
        <UiLessonEnd :action="end(read, !done(quiz.id), 'finished')" @advance="advance" />
      </template>
    </UiLessonReader>
  </ShowcaseApp>
</template>
