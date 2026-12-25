import type { InviteCodeBatch } from "@startodel/core";
import type { InviteCodeRow } from "../../ui-types/track";
import type { ProgressData, ProgressTopic } from "../../utils/progress-data";
import type { GrillReviewTopic, VerdictState } from "../../ui-types/grill";
import {
  sampleLesson,
  sampleQuestions,
  sampleTrack,
  sampleTracks,
  screenPath,
  type SampleBlock,
} from "./sample";

/**
 * Sample data for the specimens of the components page. The sample day is Wednesday, 25 November
 * 2026, the same day sample.ts calls "today".
 */
const reviewDates: Record<string, string> = {
  t01: "2026-12-16",
  t02: "2026-11-28",
  t03: "2026-11-25",
  t04: "2026-11-27",
  t05: "2026-11-23",
  t08: "2026-11-25",
};

interface SampleTopic {
  id: string;
  title: string;
  level: number;
  lessons: number;
  read: number;
}

/** The sample Topics as Progress rows. A Topic that is not in the review schedule has no date. */
export const sampleProgressTopics = (topics: SampleTopic[]): ProgressTopic[] =>
  topics.map((topic, i) => ({
    id: topic.id,
    ordinal: i + 1,
    title: topic.title,
    level: topic.level,
    read: topic.read,
    lessons: topic.lessons,
    nextReview: reviewDates[topic.id] ?? null,
    to: screenPath("track"),
  }));

/** The Progress of a learner whose one Track holds the given Topics. */
export const sampleProgress = (perTopic: ProgressTopic[]): ProgressData => ({
  perTopic,
  perTrack: sampleTracks.slice(0, 1).map((track) => ({
    trackId: track.id,
    title: track.title,
    language: track.language,
    completed: track.complete,
    levels: track.levels,
    updatedAt: "2026-11-25",
    to: screenPath("track"),
  })),
  masteryDistribution: [0, 1, 2, 3, 4].map(
    (level) => perTopic.filter((topic) => topic.level === level).length,
  ),
  grill: { answers: 42, strong: 29, partial: 9, weak: 4 },
  recentVerdicts: { strong: 9, partial: 4, weak: 2 },
  reviews: { scheduled: 7, onTime: 6 },
  activity: [],
});

/** A learner who has a Track but has not studied yet. */
export const sampleProgressEmpty: ProgressData = {
  perTopic: [],
  perTrack: [],
  masteryDistribution: [0, 0, 0, 0, 0],
  grill: { answers: 0, strong: 0, partial: 0, weak: 0 },
  recentVerdicts: { strong: 0, partial: 0, weak: 0 },
  reviews: { scheduled: 0, onTime: 0 },
  activity: [],
};

/** The Verdicts of the sample GrillSession once every answer is judged. */
export const sampleTally = sampleQuestions.reduce<Record<VerdictState, number>>(
  (tally, question) => ({ ...tally, [question.verdict]: tally[question.verdict] + 1 }),
  { strong: 0, partial: 0, weak: 0, pending: 0, none: 0 },
);

export const sampleTallyStrong: Record<VerdictState, number> = {
  strong: sampleQuestions.length,
  partial: 0,
  weak: 0,
  pending: 0,
  none: 0,
};

export const sampleReinforce: GrillReviewTopic[] = [
  { id: "t06", title: "Streams and backpressure", to: screenPath("track") },
  {
    id: "t05",
    title: "Async functions under the hood",
    to: screenPath("track"),
    dueAt: "2026-11-26",
  },
  { id: "t03", title: "Microtasks and promise jobs", to: screenPath("track"), dueAt: "2026-11-28" },
];

export const sampleConnectedApps = [
  {
    scope: "mcp" as const,
    exchangedAt: "2026-11-22",
    id: "c1",
    name: "Claude",
    host: "claude.ai",
    createdAt: "2026-11-20",
    clientName: "Study Desk",
    clientVersion: "1.9",
    lastActiveAt: "2026-11-25T09:00:00Z",
  },
  {
    scope: "mcp" as const,
    exchangedAt: "2026-11-22",
    id: "c3",
    name: "Cursor",
    host: "www.cursor.com",
    createdAt: "2026-11-22",
    clientName: "Study Desk",
    clientVersion: "1.9",
    lastActiveAt: "2026-11-28T14:42:00Z",
  },
  {
    scope: "mcp" as const,
    exchangedAt: "2026-11-22",
    id: "c2",
    name: null,
    host: "agent.example.org",
    createdAt: "2026-10-02",
    clientName: null,
    clientVersion: null,
    lastActiveAt: null,
  },
];

/** More links than the list shows at once, so the specimen has a "Show all" control. */
export const sampleSourcesLong = {
  repo: sampleTrack.sources.repo,
  docs: [
    ...sampleTrack.sources.docs,
    "https://nodejs.org/api/perf_hooks.html",
    "https://nodejs.org/api/worker_threads.html",
    "https://nodejs.org/en/learn/diagnostics/memory/using-heap-snapshot",
    "https://libuv.org/",
  ],
};

export const sampleDocument = {
  title: "Publishing rules",
  version: "2026-11-01",
  updated: "1 November 2026",
  markdown: `These rules apply to every Public Track. By publishing you confirm that you have read them.

## What you may publish

Publish lawful learning materials. Share copyrighted work only when you hold the necessary rights.

## Who can read a Public Track

Anyone with the link can read a Public Track, including the Lessons of every member Topic. Your Mastery, your reviews and your GrillSessions stay private.`,
};

const blockTitles: Record<SampleBlock["type"], string> = {
  comparison: "Measure elapsed time",
  diagram: "When a timer can run",
  theory: "Not sooner, maybe later",
  code: "timers.cjs",
  callout: "The 1 ms floor",
  link: "The Node.js event loop guide",
  video: "Talk: the event loop in depth",
  quiz: "Quiz · 2 questions",
};

/** The parts list of the sample Lesson. The ids do not match an element on the specimen page. */
export const sampleLessonIndex = sampleLesson.blocks.map((block) => ({
  id: "sample-" + block.id,
  title: blockTitles[block.type],
  done: block.type === "quiz" ? true : undefined,
}));

export const sampleHeatmapEmpty = { through: "2026-11-01", days: [], total: 0 };

export const sampleStarter = `export function measureLag(intervalMs, report) {
  // Report how late each tick fires.
}`;

export function useSampleInviteCodes() {
  const codes = reactive<InviteCodeRow[]>([
    {
      id: "1",
      batchId: "first",
      label: "December",
      codeTail: "4b61",
      status: "unused",
      redeemer: null,
      redeemedAt: null,
      revokedAt: null,
    },
    {
      id: "2",
      batchId: "first",
      label: "December",
      codeTail: "a07d",
      status: "redeemed",
      redeemer: "alex",
      redeemedAt: "2026-12-01",
      revokedAt: null,
    },
  ]);
  let next = 3;
  return {
    codes,
    async issue({ label, count }: InviteCodeBatch) {
      const batchId = String(next);
      return Array.from({ length: count }, () => {
        const code = String(next++).padStart(20, "0");
        codes.unshift({
          id: code,
          batchId,
          label,
          codeTail: code.slice(-4),
          status: "unused",
          redeemer: null,
          redeemedAt: null,
          revokedAt: null,
        });
        return code;
      });
    },
    async revoke(id: string) {
      const row = codes.find((code) => code.id === id)!;
      row.status = "revoked";
      row.revokedAt = new Date().toISOString();
    },
  };
}

export const sampleContentAudit = {
  lessonRubrics: {
    counts: { current: 1, missing: 0, stale: 0 },
    axes: [],
    weakest: [{ lessonId: "queues", minimum: 2, axes: ["clarity" as const] }],
  },
  inviteReady: false,
  subjects: {
    track: { trackId: "queue-track", checked: true, level: "green" as const },
    trackFlow: { trackId: "queue-track", checked: false, level: null },
    topics: [{ topicId: "queue-topic", title: "Queues", checked: false, level: null }],
    topicFlows: [
      { topicId: "queue-topic", title: "Queues", checked: true, level: "green" as const },
    ],
    lessons: [
      {
        lessonId: "queues",
        summary: { checked: false, level: null },
        flow: {
          checked: true,
          level: "yellow" as const,
          category: "clarity" as const,
          comment: "Trace the first item before introducing FIFO.",
        },
        terms: [
          {
            termId: "fifo",
            term: "FIFO",
            checked: true,
            level: "red" as const,
            category: "facts" as const,
            comment: "The first item added is the first one removed.",
          },
        ],
      },
    ],
    counts: { green: 2, yellow: 1, red: 1, unchecked: 3 },
  },
  lessons: [
    {
      id: "queues",
      title: "Reading a queue",
      rubric: {
        status: "current" as const,
        weakAxes: ["clarity" as const],
        currentHash: "sample",
        hash: "sample",
        runId: "first",
        recordedAt: "2026-12-01T10:00:00Z",
        revision: 1,
        accuracy: 4,
        clarity: 2,
        practice: 4,
        pacing: 4,
        style: 5,
        evidence: {
          blockId: "example",
          distinction: "Items leave in arrival order, even when another item joins.",
          changedCase: "Add C behind A and B. A still leaves first.",
        },
        findings: {
          accuracy: { blockId: "example", comment: "A leaves first after C joins the queue." },
          practice: {
            blockId: "quiz",
            comment: "A third item tests whether arrival order still holds.",
          },
          pacing: {
            blockId: "example",
            nextBlockId: "quiz",
            comment: "Enqueue precedes the removal question.",
          },
          style: { blockId: "example", comment: "The three items keep the same names." },
          clarity: {
            blockId: "example",
            nextBlockId: "quiz",
            comment: "Removal on an empty queue is unexplained.",
            correction: "Show what removal means for an empty queue before asking about it.",
          },
        },
      },
      learnerFlags: { unclear: 1, tooHard: 0 },
      blocks: [
        { blockId: "example", level: "green" as const },
        {
          blockId: "quiz",
          level: "yellow" as const,
          category: "gaps" as const,
          comment: "Explain the empty queue before asking about it.",
        },
      ],
      answers: [{ blockId: "quiz", questionIndex: 0, count: 2 }],
    },
  ],
  runs: [{ id: "first", createdAt: "2026-12-01T10:00:00Z", finishedAt: "2026-12-01T10:10:00Z" }],
};

export const sampleTrackProgress = {
  trackSlug: "node",
  nextStep: { kind: "review", title: "Event loop", href: "/reviews" },
  dueReviews: [{ topicId: "loop", title: "Event loop", hasQuiz: true }],
} satisfies import("../../ui-types/track").ProgrammeProgress;
