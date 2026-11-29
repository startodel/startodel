<script setup lang="ts">
import {
  sampleBoxes,
  sampleGrills,
  sampleQuestions,
  sampleReviewQueue,
  sampleReviews,
  sampleBoardTopics,
  sampleWeek,
  screenPath,
} from "../sample";
import { sampleReinforce, sampleTally, sampleTallyStrong } from "../sample-specimens";
const indexTag = useIndexTag();
const sampleTopics = sampleBoardTopics(indexTag);
const reviewScreens = [
  {
    screen: "reviews",
    component: "UiReviewsOverview",
    note: "The Reviews page: what is due, what comes this week and the Review Boxes.",
  },
  {
    screen: "reviews",
    component: "UiPractice",
    note: "A Practice Quiz with its outcome. The page passes the Quiz itself.",
  },
];
const answer = ref(
  "A timer callback is queued as a task once its delay elapses. It runs only after the current task and all microtasks finish.",
);
const grillPrompt = sampleQuestions[10]!.prompt;
// One ReviewItem that is overdue and was practised, and one that is due for the first time.
function reviewCard(at: number, box: number) {
  const { ordinal, title, track, level, due } = sampleReviews[at]!;
  return { title, tag: indexTag("topic", ordinal), track, level, box, due };
}
const reviewOverdue = reviewCard(0, sampleReviews[0]!.box);
const reviewFirst = reviewCard(2, 0);
const boxCounts = sampleBoxes.map((b) => b.count);
const specimenDay = "2026-11-28";
const dueItems = sampleReviewQueue(specimenDay).due;
const pads = sampleQuestions.map((q, i) => ({
  id: indexTag("question", i + 1),
  state: i < 9 ? q.verdict : i === 9 ? ("pending" as const) : ("none" as const),
  prompt: q.prompt,
  topic: sampleTopics.find((t) => t.id === q.topic),
}));
const pad = ref(5);
const draft = ref("");
const benchTitle = sampleGrills[0].title;
const grillRows = sampleGrills.slice(0, 2);
const benchAt = ref(10);
const benchDraft = ref("");
const benchState = computed(() => pads[benchAt.value]!.state);
const week = sampleWeek.map((d) => ({
  label: d.day,
  date: String(d.date),
  count: d.count,
  today: d.today,
}));
</script>
<template>
  <ShowcaseSection id="grill" title="Grill and review" :index="12" :screens="reviewScreens">
    <template #lead
      >A GrillSession is a row of test pads. The learner answers on the page. An external agent
      judges, so an answer waits for its Verdict.</template
    >
    <ShowcaseSpecimen
      id="specimen-grill-strip"
      label="Grill strip"
      note="Arrow keys move between pads"
      layout="stack"
    >
      <UiGrillStrip v-model:current="pad" :questions="pads" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-grill-question" label="Grill question and answer" layout="block">
      <UiGrillQuestion
        :number="11"
        :total="15"
        :prompt="grillPrompt"
        :topic="{ tag: indexTag('topic', 6), title: 'Streams and backpressure' }"
      >
        <UiGrillAnswer id="sample-answer" v-model="draft" @submit="draft = ''" />
      </UiGrillQuestion>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-grill-answer-states"
      label="Grill answer · sending and not saved"
      note="The box locks while the answer is sent. A failed save keeps the text and says what to do"
      layout="grid"
    >
      <UiGrillAnswer id="sample-answer-busy" :model-value="answer" :rows="4" busy />
      <UiGrillAnswer
        id="sample-answer-error"
        :model-value="answer"
        :rows="4"
        error="Could not save your answer. Check the current question and try again."
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-grill-judgment"
      label="Judgment · awaiting, strong, weak"
      layout="stack"
    >
      <UiGrillJudgment
        answer="Most likely the loop was busy: a long synchronous task or a burst of promise jobs."
        source="ui"
        answered-at="Today, 14:02"
      >
        <UiAgentPrompt
          compact
          text="Judge my open GrillSession in Startodel and record the Verdicts."
          tool="judge_grill_answer"
        />
      </UiGrillJudgment>
      <UiGrillJudgment
        answer="Most likely the loop was busy: a long synchronous task or a burst of promise jobs. Next, a garbage collection pause."
        source="ui"
        answered-at="Today, 14:02"
        verdict="strong"
        feedback="Right order, and you named the mechanism each time."
        judged-at="Today, 14:20"
      />
      <UiGrillJudgment
        answer="The timer is inaccurate."
        source="mcp"
        answered-at="Yesterday, 19:40"
        verdict="weak"
        feedback="That restates the symptom. Name what keeps the loop from reaching the timers phase."
        judged-at="Yesterday, 19:41"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-grill-bench"
      label="Grill bench"
      note="The whole session in one column. The rule above it is --s-bench-measure, 54rem: the bench never grows wider"
      layout="block"
      flush
    >
      <div class="bench">
        <p class="bench__rule s-mono" aria-hidden="true">--s-bench-measure · 54rem</p>
        <UiGrillBench
          v-model:current="benchAt"
          :title="benchTitle"
          status="open"
          :questions="pads"
          :reinforce="sampleReinforce"
          :reviews-to="screenPath('reviews')"
        >
          <UiGrillAnswer
            v-if="benchState === 'none'"
            id="sample-bench-answer"
            v-model="benchDraft"
            @submit="benchDraft = ''"
          />
          <UiGrillJudgment
            v-else
            answer="The loop was busy when the timer expired. Timers only run in the timers phase, so a long synchronous task pushes them back."
            source="ui"
            answered-at="Today, 14:02"
            :verdict="benchState === 'pending' ? undefined : benchState"
            feedback="You named the mechanism. Add one measurement you would take to confirm it in production."
            judged-at="Today, 14:20"
          >
            <UiAgentPrompt
              compact
              text="Judge my open GrillSession in Startodel and record the Verdicts."
              tool="judge_grill_answer"
            />
          </UiGrillJudgment>
        </UiGrillBench>
      </div>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-grill-row"
      label="Grill row"
      note="One session in the list of Grills: open, then finished"
      layout="block"
    >
      <ul class="s-stack" style="--s-gap: var(--s-3)">
        <UiGrillRow
          v-for="g in grillRows"
          :key="g.id"
          :to="{ hash: '#grill' }"
          :title="g.title"
          :status="g.status"
          :created-at="g.createdAt"
        />
      </ul>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-grill-summary"
      label="Grill summary"
      note="A judged session with Topics to reinforce, and a session with nothing to repeat"
      layout="stack"
    >
      <UiGrillSummary
        :tally="sampleTally"
        :topics="sampleReinforce"
        :reviews-to="screenPath('reviews')"
      />
      <UiGrillSummary :tally="sampleTallyStrong" :topics="[]" :reviews-to="screenPath('reviews')" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen id="specimen-verdict-tally" label="Verdict tally" layout="grid">
      <UiVerdictTally :strong="9" :partial="4" :weak="2" />
      <UiVerdictTally :strong="6" :partial="2" :weak="1" :pending="3" :unanswered="3" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-review-card"
      label="Review card"
      note="Overdue with the last result and the score of the Practice Quiz. Then due for the first time, with the reason an agent gave"
      layout="stack"
    >
      <UiReviewCard v-bind="reviewOverdue" overdue last-result="partial">
        <p>Practice Quiz: 3 of 5 correct</p>
        <template #actions>
          <UiButton variant="primary" icon="quiz">Practice Quiz</UiButton>
          <UiButton variant="ghost">Lessons</UiButton>
        </template>
      </UiReviewCard>
      <UiReviewCard
        v-bind="reviewFirst"
        :last-result="null"
        reason="Two partial answers in the last Grill."
      >
        <template #actions>
          <UiButton variant="primary" icon="quiz">Practice Quiz</UiButton>
          <UiButton variant="ghost">Lessons</UiButton>
        </template>
      </UiReviewCard>
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-review-intervals"
      label="Review intervals and the week"
      layout="grid"
    >
      <UiLeitnerRack :counts="boxCounts" :current="1" />
      <UiLeitnerRack :counts="boxCounts" compact />
      <UiWeekStrip :days="week" />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-review-result"
      label="Review result"
      note="What a Practice Quiz changed: the Verdict, the Review Box the Topic moved to, the next date and Mastery"
      layout="stack"
    >
      <UiPracticeOutcome
        verdict="partial"
        :correct="3"
        :total="5"
        :box="1"
        due-at="2026-12-01T09:00:00.000Z"
        :mastery="2"
        :boxes="boxCounts"
      />
      <UiPracticeOutcome
        verdict="strong"
        :correct="5"
        :total="5"
        :box="3"
        due-at="2026-12-14T09:00:00.000Z"
        :mastery="2"
      />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-review-schedule"
      label="Review schedule"
      note="The week ahead and the Review Boxes, as on Reviews and compact as on the Dashboard"
      layout="grid"
    >
      <UiReviewSchedule :week="week" :boxes="boxCounts" />
      <UiReviewSchedule :week="week" :boxes="boxCounts" compact />
    </ShowcaseSpecimen>
    <ShowcaseSpecimen
      id="specimen-due-list"
      label="Due list"
      note="The Reviews that are due, each with its interval and date. A late one says so in brass"
      layout="grid"
    >
      <UiDueList :items="dueItems" :today="specimenDay" :to="{ hash: '#grill' }" />
    </ShowcaseSpecimen>
  </ShowcaseSection>
</template>
<style scoped>
.bench {
  container: s-main / inline-size;
  display: grid;
  gap: var(--s-5);
  padding: var(--s-6);
}
.bench__rule {
  width: 100%;
  max-width: var(--s-bench-measure);
  margin-inline: auto;
  padding-bottom: var(--s-2);
  border-bottom: 2px solid var(--s-copper-fill);
  background: repeating-linear-gradient(
      to right,
      var(--s-line-strong) 0 1px,
      transparent 1px var(--s-4)
    )
    bottom / 100% var(--s-1) no-repeat;
  font-size: var(--s-text-xs);
  color: var(--s-ink-3);
}
</style>
