<script setup lang="ts">
import { checkQuizResponse, quizAnswerFeedback } from "@startodel/core";
import type { QuizDraft, QuizResult } from "../../../ui-types/quiz";
import {
  type SampleBlock,
  sampleLesson,
  sampleExerciseV2,
  sampleExerciseReport,
  useSampleExercisePractice,
  sampleLessonQuestions,
  useSampleLessonEnd,
  sampleTopicLessons,
  sampleTrack,
  screenPath,
} from "../sample";
import { sampleLessonIndex, sampleStarter } from "../sample-specimens";
const exercisePractice = useSampleExercisePractice();
const alreadyQueued = useSampleExercisePractice(true);
const end = useSampleLessonEnd();
const localePath = useLocalePath();
const publicUrl = usePublicOrigin().value + useLocalePath()(screenPath("lesson"));
const lessonScreens = [
  {
    screen: "lesson",
    component: "UiLessonReader",
    note: "A Lesson: its header, the column of Blocks with the parts list beside it, and its end.",
  },
];
function blockOf<K extends SampleBlock["type"]>(type: K) {
  return sampleLesson.blocks.find((b) => b.type === type) as Extract<SampleBlock, { type: K }>;
}
const quiz = blockOf("quiz");
const exercise = blockOf("exercise");
const { title: linkTitle, url: linkUrl, note: linkNote } = blockOf("link");
const linkBlock = { title: linkTitle, url: linkUrl, note: linkNote };
const { title: videoTitle, url: videoUrl, note: videoNote } = blockOf("video");
const videoBlock = { title: videoTitle, url: videoUrl, note: videoNote };
const theoryMarkdown = blockOf("theory").markdown;
const calloutMarkdown = blockOf("callout").markdown;
const quizQuestions = quiz.questions;
const {
  id: exerciseId,
  prompt: exercisePrompt,
  hints: exerciseHints,
  solution: exerciseSolution,
} = exercise;
const lessonRead = ref(false);
function advance(target: "next" | "review") {
  lessonRead.value = true;
  return navigateTo(localePath(screenPath(target === "review" ? "reviews" : "lesson")));
}
const specimenAnswers = ref<QuizDraft[]>([]);
const specimenComplete = ref(false);
function checkSpecimen(index: number, response: import("@startodel/core").QuizResponse) {
  return Promise.resolve(checkQuizResponse(sampleLessonQuestions[index], response));
}
const specimenResult = computed(() => ({
  perQuestion: specimenAnswers.value.map((a, i) =>
    a.unknown ? null : a.choice === quizQuestions[i]!.correct,
  ),
  feedback: sampleLessonQuestions.map((q, i) =>
    quizAnswerFeedback(q, specimenAnswers.value[i]?.choice ?? null),
  ),
}));
const quizDone = ref<QuizDraft[]>(
  quiz.questions.map((q, i) => (i ? { unknown: true } : { choice: q.correct, confidence: "sure" })),
);
const quizResult: QuizResult = {
  perQuestion: quiz.questions.map((q, i) =>
    quizDone.value[i]?.unknown ? null : quizDone.value[i]?.choice === q.correct,
  ),
  feedback: sampleLessonQuestions.map((q, i) =>
    quizAnswerFeedback(q, quizDone.value[i]?.choice ?? null),
  ),
};
const attempt = ref<import("../../ui/Exercise.vue").SavedExerciseAnswer>();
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
const lessons = sampleTopicLessons.map((l, i) => ({
  id: l.id,
  title: l.title,
  blocks: l.blocks,
  minutes: l.minutes,
  read: i < 2,
  to: screenPath("lesson"),
}));
const indexAt = sampleLessonIndex[2]!.id;
const indexStart = sampleLessonIndex.slice(0, 3);
const indexStartAt = sampleLessonIndex[0]!.id;
const prompt =
  "Use the Startodel MCP server. Read my Profile, then create a Track for my goal and write the first Lesson.";
</script>
<template>
  <ShowcaseSection id="lesson" title="Lesson" :index="11" :screens="lessonScreens">
    <template #lead
      >A Lesson is a column of Blocks. Each of the nine Block types has one renderer. Content
      written by an agent is untrusted: Markdown is escaped, links are HTTP(S) only, and a video
      loads nothing until it is played.</template
    >
    <ShowcaseSpecimen
      id="specimen-lesson-header"
      label="Lesson header"
      note="Share aligns with the reading column and Mastery with the Block index. On phones both follow the title."
      layout="stack"
      class="lesson-blocks"
    >
      <UiLessonHeader :title="sampleLesson.title" :minutes="sampleLesson.minutes">
        <NuxtLinkLocale :to="screenPath('public-profile')">@alice</NuxtLinkLocale>
      </UiLessonHeader>
      <UiLessonHeader
        title="The timers phase"
        :minutes="1"
        :share="{ url: publicUrl, title: 'The timers phase' }"
        :mastery="sampleLesson.topic.level"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-lesson-index"
      label="Lesson index"
      note="The outline marks the current and completed Blocks. On a phone, open the Lesson screen to try the Block menu."
    >
      <div class="aside">
        <UiLessonIndex :blocks="sampleLessonIndex" :current="indexAt" />
      </div>
      <div class="aside">
        <UiLessonIndex :blocks="indexStart" :current="indexStartAt" label="In this preview" />
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-lesson-block"
      label="Lesson block · theory and callout"
      note="The Block header names the Callout once"
      layout="stack"
      class="lesson-blocks"
    >
      <UiLessonBlock :index="1" :block="blockOf('theory')">
        <UiProse :markdown="theoryMarkdown" />
      </UiLessonBlock>
      <UiLessonBlock :index="3" :block="blockOf('callout')">
        <UiProse :markdown="calloutMarkdown" size="sm" />
      </UiLessonBlock>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-callout" label="Callout · kinds" layout="stack">
      <UiCallout kind="tip"
        ><p>Measure before you tune. The loop is rarely the bottleneck.</p></UiCallout
      >
      <UiCallout kind="gotcha"
        ><p>A zero timeout is not zero. Node.js raises it to 1 ms.</p></UiCallout
      >
      <UiCallout kind="production"
        ><p>Alert on event loop lag at the 99th percentile, not on the mean.</p></UiCallout
      >
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-link-video" label="Link and video" layout="grid">
      <UiResourceLink v-bind="linkBlock" />
      <UiVideoEmbed v-bind="videoBlock" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-quiz-answering"
      label="Quiz · answering"
      note="Choose a wrong answer to see its feedback and the question summary."
      layout="block"
    >
      <UiQuizSession
        v-if="!specimenComplete"
        mode="lesson"
        name="specimen-open"
        v-model="specimenAnswers"
        :questions="quizQuestions"
        :check="checkSpecimen"
        @finish="specimenComplete = true"
      />
      <UiLessonQuizResult
        v-else
        :answers="specimenAnswers"
        :questions="quizQuestions"
        :result="specimenResult"
        @retry="((specimenComplete = false), (specimenAnswers = []))"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-quiz-judged"
      label="Quiz · judged"
      note="One correct choice and one reported gap"
      layout="block"
    >
      <UiLessonQuizResult :answers="quizDone" :questions="quizQuestions" :result="quizResult" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-quiz-read-only"
      label="Quiz · read only"
      note="A visitor of a Public Track reads the questions. Start the Track to answer"
      layout="block"
    >
      <UiQuiz name="specimen-read" :questions="quizQuestions" read-only />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-exercise"
      label="Exercise"
      note="Hints open one at a time. The solution is fetched on request"
      layout="block"
    >
      <UiExercise
        lesson-id="design-components"
        :block-id="exerciseId"
        :prompt="exercisePrompt"
        :hints="exerciseHints"
        can-save
        has-solution
        :attempt="attempt"
        @save="saveAnswer($event)"
        @assess="attempt && (attempt.assessment = $event)"
        :solution="solution"
        @reveal="solution = exerciseSolution"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-exercise-read-only"
      label="Exercise · read only"
      note="On a Public Track the task and the hints are shown. The solution stays with the Owner"
      layout="block"
    >
      <UiExercise
        lesson-id="design-components"
        block-id="exercise-read-only"
        :prompt="exercisePrompt"
        :hints="exerciseHints"
        read-only
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-exercise-v2"
      label="Exercise v2 · Solve and Later"
      layout="block"
    >
      <UiLessonBlock :index="3" :block="sampleExerciseV2">
        <UiExerciseAnnouncement :exercise="sampleExerciseV2" v-bind="exercisePractice" />
      </UiLessonBlock>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-exercise-history"
      label="Exercise Attempt history and review notes"
      layout="block"
    >
      <UiExerciseHistory :actions="exercisePractice.actions" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-exercise-queued"
      label="Exercise v2 · in Practice Queue"
      layout="block"
    >
      <UiLessonBlock :index="3" :block="sampleExerciseV2">
        <UiExerciseAnnouncement :exercise="sampleExerciseV2" v-bind="alreadyQueued" />
      </UiLessonBlock>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-exercise-check"
      label="Check · waiting, visible and hidden results, incomplete report"
      layout="grid"
    >
      <UiTestRunner running />
      <UiTestRunner :report="sampleExerciseReport(false)" />
      <UiTestRunner :report="sampleExerciseReport(true)" />
      <UiTestRunner
        :report="{ runResults: { version: 2, status: 'error', tests: [] }, hiddenChecks: [] }"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-exercise-workbench"
      label="Exercise workbench · saved attempts"
      layout="grid"
    >
      <UiExerciseWorkbench
        v-for="save in ['unsaved', 'saving', 'saved'] as const"
        :key="save"
        :save="save"
      >
        <template #editor><UiCodeViewer language="javascript" :code="sampleStarter" /></template>
      </UiExerciseWorkbench>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-exercise-editor"
      label="Exercise editor"
      note="The editor inside an Exercise. The draft is kept in this browser, and Reset returns the starter code"
      layout="block"
    >
      <UiExerciseEditor
        :starter="sampleStarter"
        language="javascript"
        lesson-id="design-components"
        block-id="editor"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-lesson-list" label="Lesson list" layout="stack">
      <UiLessonList :lessons="lessons" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-public-lesson-end" label="Public Lesson end">
      <UiPublicLessonEnd
        :track-title="sampleTrack.title"
        :track-to="screenPath('public-track')"
        :start-to="screenPath('signin')"
        :share-url="publicUrl"
        :share-title="sampleLesson.title"
        :share-text="$t('public.lessonShareText', { track: sampleTrack.title })"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-lesson-end"
      label="Lesson end"
      note="Continue to the next Lesson or take the due Review. A finished Track, a pending Quiz and a failed read are shown below."
      layout="stack"
    >
      <UiLessonEnd :action="end(lessonRead, true, 'review-due')" @advance="advance" />
      <UiLessonEnd :action="end(true, true)" />
      <UiLessonEnd :action="end(true, false, 'finished')" />
      <UiLessonEnd :action="end(false, false)" failed />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-agent-prompt"
      label="Agent prompt"
      note="How work passes to the learner's own agent"
      layout="grid"
    >
      <UiAgentPrompt :text="prompt" tool="create_track" label="Prompt for your agent" />
      <UiAgentPrompt
        compact
        text="Write the first Lesson for the Topic node/streams-backpressure in Startodel."
        tool="create_lesson"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-next-up"
      label="Next up"
      note="The only live plate on a page"
      layout="stack"
    >
      <UiNextUp
        kind="Continue Lesson"
        title="When does a timer actually run?"
        why="You read four of seven Blocks. The Quiz at the end raises Timers and scheduling to Mastery 2."
      >
        <template #actions>
          <UiButton variant="primary" icon-right="arrow-right">Continue Lesson</UiButton>
        </template>
      </UiNextUp>
      <UiNextUp
        kind="Study"
        title="Streams and backpressure"
        why="Both prerequisites are complete. The Topic has no Lessons yet, so the next step is your agent's."
        prompt="Write the first Lesson for the Topic node/streams-backpressure. Include a Quiz and one Exercise."
        tool="create_lesson"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-first-track"
      label="First Track"
      note="The dashboard of a learner with no Track: before an agent is connected, and after"
      layout="stack"
    >
      <UiFirstTrack
        :connected="false"
        :prompt="prompt"
        :connect-to="screenPath('connect')"
        :browse-to="screenPath('public-track')"
      />
      <UiFirstTrack connected :prompt="prompt" :browse-to="screenPath('public-track')" />
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
.lesson-blocks {
  container: s-main / inline-size;
}
.aside {
  width: 13rem;
  max-width: 100%;
  align-self: start;
}
</style>
