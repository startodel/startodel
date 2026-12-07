<script setup lang="ts">
import type { QuizDraft, QuizResult } from "../../../ui-types/quiz";
import {
  type SampleBlock,
  sampleLesson,
  sampleTopicLessons,
  sampleTrack,
  screenPath,
} from "../sample";
import { sampleLessonIndex, sampleStarter } from "../sample-specimens";
const indexTag = useIndexTag();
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
const specimenAnswers = ref<QuizDraft[]>([]);
const specimenComplete = ref(false);
function checkSpecimen(index: number, response: import("@startodel/core").QuizResponse) {
  const question = quizQuestions[index]!;
  return Promise.resolve({
    correct: "choice" in response ? response.choice === question.correct : null,
    correctIndex: question.correct,
    explanation: question.explanation,
  });
}
const specimenResult = computed(() => ({
  perQuestion: specimenAnswers.value.map((a, i) =>
    a.unknown ? null : a.choice === quizQuestions[i]!.correct,
  ),
  feedback: quizResult.feedback,
}));
const quizDone = ref<QuizDraft[]>(
  quiz.questions.map((q, i) => (i ? { unknown: true } : { choice: q.correct, confidence: "sure" })),
);
const quizResult: QuizResult = {
  perQuestion: quiz.questions.map((q, i) =>
    quizDone.value[i]?.unknown ? null : quizDone.value[i]?.choice === q.correct,
  ),
  feedback: quiz.questions.map((q) => ({ correctIndex: q.correct, explanation: q.explanation })),
};
const attempt = ref<import("../../ui/Exercise.vue").SavedExerciseAnswer>();
function saveAnswer(answer: string) {
  attempt.value = { answer, assessment: null, createdAt: new Date().toISOString() };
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
      note="Reading time and author on a public Lesson. Reading time and Mastery in the workspace."
      layout="stack"
    >
      <UiLessonHeader :title="sampleLesson.title" :minutes="sampleLesson.minutes">
        <NuxtLinkLocale :to="screenPath('public-profile')">@alice</NuxtLinkLocale>
      </UiLessonHeader>
      <UiLessonHeader title="The timers phase" :minutes="1">
        <UiMastery :level="sampleLesson.topic.level" size="sm" />
      </UiLessonHeader>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-lesson-index"
      label="Lesson index"
      note="The parts list beside the column. It marks the Block in view and the Blocks that are done"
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
      note="The margin names the Block, so a callout inside it drops its own label"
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
      note="The correct option arrives with the result, never with the questions"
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
      <UiQuiz
        v-else
        v-model="specimenAnswers"
        name="specimen-open"
        :questions="quizQuestions"
        :result="specimenResult"
        lesson-attempt
        @retry="((specimenComplete = false), (specimenAnswers = []))"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-quiz-judged"
      label="Quiz · judged"
      note="One correct choice and one reported gap"
      layout="block"
    >
      <UiQuiz
        v-model="quizDone"
        name="specimen-done"
        :questions="quizQuestions"
        :result="quizResult"
        lesson-attempt
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-quiz-read-only"
      label="Quiz · read only"
      note="A visitor of a Public Track reads the questions. Answering needs a Fork"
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
      note="The main button goes on and marks the Lesson read. Press either button to see it read. Below: read, the last Lesson, and a failed mark"
      layout="stack"
    >
      <UiLessonEnd
        :read="lessonRead"
        :previous="{
          label: indexTag('lesson', 1) + ' Tasks and timers',
          to: { hash: '#lesson' },
        }"
        :next="{ label: indexTag('lesson', 3) + ' Microtasks', to: { hash: '#lesson' } }"
        :topic-to="{ hash: '#lesson' }"
        @mark="lessonRead = true"
        @advance="lessonRead = true"
      />
      <UiLessonEnd
        read
        :completion="{
          unlocked: ['Microtasks'],
          next: { label: $t('track.continue'), to: { hash: '#lesson' } },
        }"
        :previous="{
          label: indexTag('lesson', 1) + ' Tasks and timers',
          to: { hash: '#lesson' },
        }"
        :next="{ label: indexTag('lesson', 3) + ' Microtasks', to: { hash: '#lesson' } }"
        :topic-to="{ hash: '#lesson' }"
      />
      <UiLessonEnd
        :previous="{ label: indexTag('lesson', 3) + ' Microtasks', to: { hash: '#lesson' } }"
        :topic-to="{ hash: '#lesson' }"
      />
      <UiLessonEnd
        failed
        :next="{ label: indexTag('lesson', 2) + ' Promises', to: { hash: '#lesson' } }"
        :topic-to="{ hash: '#lesson' }"
      />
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
      <UiFirstTrack :connected="false" :prompt="prompt" :connect-to="screenPath('connect')" />
      <UiFirstTrack connected :prompt="prompt" />
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
.lesson-blocks {
  container: s-main / inline-size;
}
.aside {
  width: 15rem;
  max-width: 100%;
  align-self: start;
}
</style>
