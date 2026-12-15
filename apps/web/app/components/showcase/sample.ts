import type {
  ExerciseActions,
  ExercisePractice,
  ExerciseHistoryEntry,
} from "../../ui-types/exercise";
import type { ExerciseReport } from "@startodel/core";
import { lessonEndAction } from "../../ui-types/lesson";
import {
  learnerQuizQuestion,
  type PublicBlock,
  type PublicExercise,
  type PublicQuizQuestion,
} from "@startodel/core";
import type { IndexTag } from "../../composables/useIndexTag";
import type { BoardEdge, BoardTopic } from "../../ui-types/board";
import type { NavItem, NavTrack, NavUser } from "../../ui-types/nav";
import type { VerdictState } from "../../ui-types/grill";
import type { McpTokenRow } from "../../ui-types/mcp";
import type { TrackRow } from "../../ui-types/dashboard";
import type { ReviewQueue } from "../../ui-types/review";
import type { TopicDetails } from "../../ui-types/topic";
import type { ProgressData } from "../../utils/progress-data";

/** Sample data for the showcase. Nothing here is read from or written to the database. */
export const screenPath = (screen: string) => `/design/screens/${screen}`;

export const sampleTrackPages = {
  track: screenPath("track"),
  audit: { path: screenPath("track"), query: { state: "audit" } },
  analytics: screenPath("analytics"),
  codes: { path: screenPath("track"), query: { state: "codes" } },
};

export const grillSessionsPath = { path: screenPath("grill"), query: { state: "sessions" } };

export const sampleUser: NavUser = { name: "Alice Petrova", login: "alice" };

export function useSampleNav(dueCount?: () => number | undefined) {
  const { t } = useI18n();
  return computed<NavItem[]>(() => [
    {
      id: "dashboard",
      label: t("nav.dashboard"),
      icon: "dashboard",
      to: screenPath("dashboard"),
    },
    {
      id: "reviews",
      label: t("nav.reviews"),
      icon: "review",
      to: screenPath("reviews"),
      count: dueCount?.() ?? 4,
    },
    { id: "grills", label: t("nav.grills"), icon: "grill", to: grillSessionsPath },
    {
      id: "progress",
      label: t("nav.progress"),
      icon: "progress",
      to: screenPath("progress"),
    },
    { id: "flags", label: t("comments.nav"), icon: "comment", to: screenPath("flags"), count: 1 },
    {
      id: "settings",
      label: t("nav.settings"),
      icon: "settings",
      to: screenPath("settings"),
    },
  ]);
}

export const sampleNavTracks: NavTrack[] = [
  {
    id: "node",
    title: "Node.js runtime internals",
    language: "en",
    to: screenPath("track"),
    percent: 50,
  },
  {
    id: "pg",
    title: "PostgreSQL for backend engineers",
    language: "en",
    to: screenPath("track"),
    percent: 22,
  },
  { id: "go", title: "Go concurrency", language: "ru", to: screenPath("track"), percent: 0 },
];

interface SampleTopic extends Omit<BoardTopic, "tag" | "lessonCount" | "readCount"> {
  slug: string;
  lessons: number;
  read: number;
  box: number | null;
  due: string | null;
}

export const sampleTrack = {
  title: "Node.js runtime internals",
  goal: "Explain production latency problems from first principles",
  sources: {
    repo: "https://github.com/nodejs/node",
    docs: [
      "https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick",
      "https://v8.dev/blog/trash-talk",
    ],
  },
};

const sampleTopics: SampleTopic[] = [
  {
    id: "t01",
    slug: "js/execution-contexts",
    title: "Call stack and execution contexts",
    level: 4,
    lessons: 3,
    read: 3,
    box: 4,
    due: "in 21 days",
  },
  {
    id: "t02",
    slug: "node/event-loop-phases",
    title: "Event loop phases",
    level: 3,
    lessons: 4,
    read: 4,
    box: 3,
    due: "in 3 days",
  },
  {
    id: "t03",
    slug: "js/microtasks",
    title: "Microtasks and promise jobs",
    level: 3,
    lessons: 3,
    read: 3,
    box: 2,
    due: "today",
  },
  {
    id: "t04",
    slug: "node/timers",
    title: "Timers and scheduling",
    level: 2,
    lessons: 3,
    read: 3,
    box: 1,
    due: "in 2 days",
  },
  {
    id: "t05",
    slug: "js/async-functions",
    title: "Async functions under the hood",
    level: 1,
    lessons: 2,
    read: 2,
    box: 0,
    due: "2 days ago",
  },
  {
    id: "t06",
    slug: "node/streams-backpressure",
    title: "Streams and backpressure",
    level: 1,
    lessons: 3,
    read: 3,
    box: null,
    due: null,
  },
  {
    id: "t07",
    slug: "node/worker-threads",
    title: "Worker threads",
    level: 0,
    lessons: 2,
    read: 0,
    box: null,
    due: null,
  },
  {
    id: "t08",
    slug: "v8/garbage-collection",
    title: "Garbage collection in V8",
    level: 2,
    lessons: 3,
    read: 3,
    box: 2,
    due: "today",
  },
  {
    id: "t09",
    slug: "v8/heap-snapshots",
    title: "Memory leaks and heap snapshots",
    level: 0,
    lessons: 2,
    read: 1,
    box: null,
    due: null,
  },
  {
    id: "t10",
    slug: "v8/hidden-classes",
    title: "Hidden classes and inline caches",
    level: 1,
    lessons: 2,
    read: 2,
    box: null,
    due: null,
  },
  {
    id: "t11",
    slug: "v8/jit-tiers",
    title: "JIT tiers: Ignition to TurboFan",
    level: 0,
    lessons: 0,
    read: 0,
    box: null,
    due: null,
  },
  {
    id: "t12",
    slug: "node/profiling-production",
    title: "Profiling in production",
    level: 0,
    lessons: 0,
    read: 0,
    box: null,
    due: null,
  },
];

export function sampleBoardTopics(indexTag: IndexTag) {
  return sampleTopics.map((topic, i) => ({
    ...topic,
    lessonCount: topic.lessons,
    readCount: topic.read,
    tag: indexTag("topic", i + 1),
  }));
}

export const sampleEdges: BoardEdge[] = [
  { from: "t01", to: "t02" },
  { from: "t01", to: "t08" },
  { from: "t01", to: "t10" },
  { from: "t02", to: "t03" },
  { from: "t02", to: "t04" },
  { from: "t02", to: "t07" },
  { from: "t03", to: "t05" },
  { from: "t04", to: "t06" },
  { from: "t05", to: "t06" },
  { from: "t08", to: "t09" },
  { from: "t10", to: "t11" },
  { from: "t09", to: "t12" },
  { from: "t11", to: "t12" },
];

export const sampleTopicLessons = [
  { id: "l01", title: "The timers phase and the min-heap", blocks: 6, minutes: 9, read: true },
  { id: "l02", title: "When does a timer actually run?", blocks: 7, minutes: 12, read: true },
  {
    id: "l03",
    title: "setImmediate, nextTick and where each belongs",
    blocks: 5,
    minutes: 8,
    read: true,
  },
];

// Track
const timerObjectives = [
  "Trace a timer callback through the event loop.",
  "Measure the delay before a callback runs.",
  "Identify the work that delayed a timer.",
];
const timerSummary = "A timer sets the earliest time its callback can run.";
/** A sample Topic in the shape of the product's Topic details. */
export function sampleTopicDetails(id: string | undefined): TopicDetails | undefined {
  const topic = sampleTopics.find((t) => t.id === id);
  if (!topic) return;
  const linked = (ids: string[]) =>
    sampleTopics.filter((t) => ids.includes(t.id)).map(({ id, title }) => ({ id, title }));
  return {
    topic: {
      id: topic.id,
      title: topic.title,
      slug: topic.slug,
      summary: topic.id === "t04" ? timerSummary : null,
      objectives: topic.id === "t04" ? timerObjectives : [],
    },
    mastery: { level: topic.level },
    practiceLevel: topic.id === "t04" ? 1 : undefined,
    lessons: sampleTopicLessons.slice(0, topic.lessons).map((lesson, i) => ({
      id: lesson.id,
      title: lesson.title,
      readAt: i < topic.read ? "2026-11-20T09:00:00.000Z" : null,
    })),
    prerequisites: linked(sampleEdges.filter((e) => e.to === id).map((e) => e.from)),
    dependents: linked(sampleEdges.filter((e) => e.from === id).map((e) => e.to)),
  };
}

export type SampleBlock =
  | Extract<PublicBlock, { type: "comparison" | "diagram" }>
  | { id: string; type: "theory"; markdown: string }
  | { id: string; type: "code"; language: string; title: string; code: string; explanation: string }
  | { id: string; type: "callout"; variant: "gotcha" | "production" | "tip"; markdown: string }
  | { id: string; type: "link"; title: string; url: string; note: string }
  | { id: string; type: "video"; title: string; url: string; note: string }
  | {
      id: string;
      type: "quiz";
      questions: (PublicQuizQuestion & { correct: number; explanation: string })[];
    }
  | { id: string; type: "exercise"; prompt: string; hints: string[]; solution: string };

export const sampleLessonQuestions = [
  {
    prompt:
      "A timer expires during a synchronous loop. Why does its callback **not** interrupt the loop?",
    options: [
      {
        text: "The timer resets whenever the loop iterates.",
        feedback: "The delay keeps counting while the loop runs.",
      },
      { text: "The callback passed to `setTimeout` waits for the loop to return." },
      {
        text: "The timer delay starts when the loop returns.",
        feedback: "The delay starts when the timer is scheduled.",
      },
      {
        text: "The timer drops the callback when it misses its deadline.",
        feedback: "The callback stays eligible after the delay expires.",
      },
    ],
    correctIndex: 1,
    explanation:
      "JavaScript runs the loop to completion. The expired timer becomes eligible to run when control returns to the event loop.",
  },
  {
    prompt: "What will this print?",
    code: {
      language: "js",
      source:
        'readFile("input.txt", () => {\n  setTimeout(() => console.log("timer"), 0);\n  setImmediate(() => console.log("immediate"));\n});',
    },
    options: [
      {
        text: "timer then immediate",
        feedback: "An immediate scheduled inside the I/O callback runs in the check phase.",
      },
      { text: "immediate then timer" },
      {
        text: "The order is not defined.",
        feedback: "Scheduling inside the I/O callback fixes the order here.",
      },
    ],
    correctIndex: 1,
    explanation:
      "After the poll phase the loop enters the check phase, where immediates run, before it returns to timers.",
  },
];

export const sampleExerciseV2: PublicExercise = {
  type: "exercise",
  id: "timer-lag",
  introduction: "Practice measuring event loop lag with a timer.",
  difficulty: "easy",
  capstone: false,
  kind: "write",
  statement: {
    goal: "Compute how late a timer fired.",
    requirements: ["Return the delay in milliseconds."],
    examples: [{ input: "100, 112", output: "12" }],
    constraints: ["Return zero if the timer fired early."],
    estimatedMinutes: 5,
  },
  files: [
    { role: "starter", path: "lag.js", content: "export function lag(due, now) {\n  return 0;\n}" },
    { role: "test", path: "lag.test.js", content: "assert.equal(lag(100, 112), 12);" },
  ],
  checks: [{ id: "late", title: "Measures a late timer", visibility: "visible" }],
};

const lagSolution = "export function lag(due, now) {\n  return Math.max(0, now - due);\n}";
export function sampleExerciseReport(pass: boolean): ExerciseReport {
  return {
    runResults: {
      version: 2,
      status: pass ? "pass" : "fail",
      tests: [
        {
          name: "Measures a late timer",
          status: pass ? "pass" : "fail",
          message: pass ? "" : "Expected 12, actual 0",
          output: pass ? "12 ms" : "0 ms",
        },
      ],
    },
    hiddenChecks: [
      { title: "Handles an early timer", ...(!pass && { onFail: "Consider the lower bound." }) },
    ],
  };
}
export function useSampleExercisePractice(queuedInitially = false) {
  const practice = reactive<ExercisePractice>({
    hash: "timers",
    steps: [
      { stepId: null, queued: queuedInitially, solved: false, hintTiers: ["nudge", "concept"] },
    ],
  });
  const history: ExerciseHistoryEntry[] = [
    {
      ...sampleExerciseReport(true),
      files: { "lag.js": lagSolution },
      id: "sample",
      createdAt: "2026-03-01T10:00:00Z",
      assessment: "got-it",
      versionStatus: "current",
      feedback: null,
      reviewNote: "The lower bound is explicit. Keep the two timestamps in the same unit.",
    },
  ];
  const actions: ExerciseActions = {
    async defer(_, step) {
      step.queued = true;
      return true;
    },
    async hint(_, tier) {
      return tier === "nudge"
        ? "Compare the two timestamps."
        : "Use `Math.max` to exclude negative delays.";
    },
    async solution(step) {
      step.queued = true;
      return {
        files: [{ path: "answer.js", role: "solution", content: lagSolution }],
        explanation: "Subtract the scheduled time and keep the result at or above zero.",
      };
    },
    async check(step, input) {
      if (!("files" in input)) throw new Error("The timer example expects a file.");
      const { files } = input;
      const pass = files["lag.js"] === lagSolution;
      step.solved = pass;
      step.queued = true;
      const attempt: ExerciseHistoryEntry = {
        ...sampleExerciseReport(pass),
        files,
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        assessment: pass ? "got-it" : "not-yet",
        versionStatus: "current",
        feedback: null,
        reviewNote: null,
      };
      history.unshift(attempt);
      return attempt;
    },
    async review(id, reviewNote) {
      const entry = history.find((item) => item.id === id);
      if (entry) entry.reviewNote = reviewNote;
      return { reviewNote };
    },
    async history() {
      return history;
    },
  };
  return { practice, actions, lessonId: queuedInitially ? "design-queued" : "design-timers" };
}

export const sampleLesson = {
  id: "design-timers",
  terms: [
    {
      id: "callback",
      term: "callback",
      aliases: ["callbacks"],
      definition: "A function passed to other code to run when its work is ready.",
    },
  ],
  ordinal: 2,
  topicOrdinal: 4,
  topic: sampleTopics[3]!,
  title: "When does a timer actually run?",
  minutes: 12,
  blocks: [
    {
      id: "b01",
      type: "theory",
      markdown: `\`setTimeout(fn, 100)\` does not promise that \`fn\` runs after 100 ms. It promises that \`fn\` will not run **sooner**.

Node.js keeps timers in a min-heap ordered by expiry time. At the start of each loop iteration, the **timers phase** runs every callback whose time has passed. Then the loop moves on to pending callbacks, poll, check and close. A timer that expires while the loop is busy elsewhere waits for the next pass.

Two consequences follow:

- A long synchronous task delays every timer behind it.
- Between two tasks, Node.js drains \`process.nextTick\` callbacks and then promise jobs. A timer never cuts in front of them.`,
    },
    {
      id: "b02",
      type: "code",
      language: "js",
      title: "timers.cjs",
      code: `const start = performance.now();
const since = () => Math.round(performance.now() - start) + " ms";

setTimeout(() => console.log("timer", since()), 10);
setImmediate(() => console.log("immediate", since()));
Promise.resolve().then(() => console.log("promise job", since()));
process.nextTick(() => console.log("nextTick", since()));

// Block the loop for 50 ms.
while (performance.now() - start < 50);
console.log("sync done", since());`,
      explanation:
        "The output is `sync done`, `nextTick`, `promise job`, `timer`, `immediate`, all at about 50 ms. The timer asked for 10 ms and got 50.",
    },
    {
      id: "elapsed",
      type: "comparison",
      title: "Report the elapsed time",
      language: "js",
      labels: "bad-good",
      before: "report(intervalMs);",
      after: "report(performance.now() - start);",
      explanation: "Measure how long the timer actually waited.",
    },
    {
      id: "timer",
      type: "diagram",
      title: "When a timer can run",
      caption:
        "Once the delay has elapsed, the callback still waits for the event loop to reach it.",
      source: "flowchart TD\n  A[Timer scheduled] --> B[Delay elapses] --> C[Callback can run]",
    },
    {
      id: "b03",
      type: "callout",
      variant: "gotcha",
      markdown:
        "**`setTimeout(fn, 0)` is not zero.** Node.js raises any delay below 1 ms to 1 ms. Browsers clamp nested timers to 4 ms after five levels. Do not use a zero timer to order work precisely.",
    },
    {
      id: "b04",
      type: "link",
      title: "The Node.js event loop",
      url: "https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick",
      note: "The official guide. Read the phases overview, then the section that compares setImmediate() with setTimeout().",
    },
    {
      id: "b05",
      type: "video",
      title: "What the heck is the event loop anyway?",
      url: "https://www.youtube.com/watch?v=8aGhZQkoFbQ",
      note: "Philip Roberts, JSConf EU. 26 minutes. It shows the browser, but the queue model carries over.",
    },
    {
      id: "b06",
      type: "quiz",
      questions: sampleLessonQuestions.map((q) => ({
        ...learnerQuizQuestion(q),
        correct: q.correctIndex,
        explanation: q.explanation,
      })),
    },
    {
      id: "b07",
      type: "exercise",
      prompt:
        "Write `measureLag(intervalMs, report)`. It reports how late each tick of a repeating timer fires, so that you can chart event loop lag. A late tick must not shift every later tick.\n\n```js\nexport function measureLag(intervalMs, report) {\n  const start = performance.now();\n}\n```",
      hints: [
        "Compare `performance.now()` with the time the tick was due, not with the previous tick.",
        "Schedule each tick from its planned time, not from the time the callback ran.",
      ],
      solution: `\`\`\`js
export function measureLag(intervalMs, report) {
  let due = performance.now() + intervalMs;
  let timer = setTimeout(function tick() {
    const now = performance.now();
    report(now - due);
    due += intervalMs;
    timer = setTimeout(tick, Math.max(0, due - now));
  }, intervalMs);
  return () => clearTimeout(timer);
}
\`\`\`

In production, prefer \`perf_hooks.monitorEventLoopDelay()\`. It samples in native code and costs less.`,
    },
  ] satisfies SampleBlock[] as SampleBlock[],
};

export function useSampleLessonEnd() {
  const { t } = useI18n();
  return (
    read: boolean,
    quizPending: boolean,
    state: "study" | "review-due" | "finished" = "study",
  ) => {
    const finished = state === "finished";
    const action = lessonEndAction(
      {
        lessonId: "first",
        topic: sampleLesson.topic,
        track: { slug: "node", title: sampleTrack.title },
        step: finished
          ? { kind: "plan" }
          : { kind: "study", lessonId: sampleLesson.id, title: sampleLesson.title },
        secondaryReview:
          state === "study"
            ? null
            : { title: sampleLesson.topic.title, href: screenPath("reviews") },
        read,
        quizPending,
        topicComplete: state !== "study" && read,
      },
      t,
    );
    return {
      ...action,
      to: screenPath(finished ? "track" : "lesson"),
      back: screenPath("track") + "?state=topic",
    };
  };
}

export interface SampleQuestion {
  topic: string;
  prompt: string;
  verdict: Exclude<VerdictState, "pending" | "none">;
  answer?: string;
  comment?: string;
}

export const sampleQuestions: SampleQuestion[] = [
  {
    topic: "t01",
    verdict: "strong",
    prompt:
      "What is an execution context? What does the engine push onto the call stack when a function is called?",
  },
  {
    topic: "t02",
    verdict: "strong",
    prompt: "Name the phases of the Node.js event loop in order. What runs in each?",
  },
  {
    topic: "t02",
    verdict: "partial",
    prompt:
      "Why does `setImmediate` always run before `setTimeout(fn, 0)` inside an I/O callback, but not at the top level?",
  },
  {
    topic: "t03",
    verdict: "strong",
    prompt:
      "When exactly does the microtask queue drain? Compare `process.nextTick` with a promise job.",
  },
  {
    topic: "t03",
    verdict: "partial",
    prompt: "How can a chain of promise jobs starve I/O? How would you detect it?",
  },
  {
    topic: "t04",
    verdict: "strong",
    prompt: "A timer set for 100 ms fires at 340 ms. List the possible causes, most likely first.",
    answer:
      "Most likely the loop was busy: a long synchronous task or a burst of promise jobs, so the timers phase came late. Next, a garbage collection pause. A major collection can take tens of milliseconds. Then CPU starvation: a throttled container or a noisy neighbour. Last, my own code re-armed the timer.",
    comment:
      "Right order, and you named the mechanism each time. To reach level 4, add that timers are checked once per loop iteration, so a slow poll phase delays them too.",
  },
  {
    topic: "t04",
    verdict: "strong",
    prompt: "How does Node.js store timers, and why does that structure fit the job?",
  },
  {
    topic: "t05",
    verdict: "partial",
    prompt:
      "What does `await` compile down to? How many ticks does awaiting a native promise take?",
  },
  {
    topic: "t05",
    verdict: "strong",
    prompt: "Why does an unhandled rejection in an async function not crash at the throw site?",
  },
  {
    topic: "t06",
    verdict: "weak",
    prompt: "Explain backpressure in a `pipeline` of streams. What does `highWaterMark` control?",
    answer:
      "highWaterMark is the maximum size of a chunk. Backpressure is when the stream is slow.",
    comment:
      "`highWaterMark` is a buffer threshold, not a chunk size. Backpressure is the signal, `write()` returning `false`, that tells the source to pause until `drain`. Read the second Lesson in Streams and backpressure again.",
  },
  {
    topic: "t08",
    verdict: "strong",
    prompt: "Describe the generational heap in V8. What is promoted, and when?",
  },
  {
    topic: "t08",
    verdict: "strong",
    prompt: "What makes a scavenge cheap and a mark-compact expensive?",
  },
  {
    topic: "t10",
    verdict: "partial",
    prompt: "What is a hidden class? Write code that makes a call site megamorphic.",
  },
  {
    topic: "t06",
    verdict: "weak",
    prompt: "What happens when you ignore the return value of `writable.write()`?",
  },
  {
    topic: "t01",
    verdict: "strong",
    prompt: "How does a closure keep a variable alive after its function returns?",
  },
];

export const sampleReviews = [
  {
    ordinal: 5,
    title: "Async functions under the hood",
    track: "Node.js runtime internals",
    level: 1,
    box: 0,
    due: "2 days overdue",
    overdue: true,
    questions: 5,
  },
  {
    ordinal: 14,
    title: "MVCC and snapshots",
    track: "PostgreSQL for backend engineers",
    level: 2,
    box: 0,
    due: "1 day overdue",
    overdue: true,
    questions: 4,
  },
  {
    ordinal: 3,
    title: "Microtasks and promise jobs",
    track: "Node.js runtime internals",
    level: 3,
    box: 2,
    due: "due today",
    overdue: false,
    questions: 6,
  },
  {
    ordinal: 8,
    title: "Garbage collection in V8",
    track: "Node.js runtime internals",
    level: 2,
    box: 2,
    due: "due today",
    overdue: false,
    questions: 0,
  },
];

const sampleUpcoming = [
  { ordinal: 4, title: "Timers and scheduling", level: 2, box: 1, days: 2, questions: 4 },
  { ordinal: 2, title: "Event loop phases", level: 3, box: 3, days: 3, questions: 5 },
  { ordinal: 16, title: "B-tree indexes", level: 1, box: 2, days: 6, questions: 0 },
];

// Dashboard, Reviews
export const sampleDay = (today: string, days: number) =>
  new Date(Date.parse(today) + days * 86400000).toISOString();
const sampleReviewNotes = [
  { lastResult: "partial", practiceCorrect: 3, practiceTotal: 5, reason: null },
  { lastResult: "weak", practiceCorrect: null, practiceTotal: null, reason: null },
  { lastResult: "strong", practiceCorrect: 6, practiceTotal: 6, reason: null },
  {
    lastResult: "partial",
    practiceCorrect: null,
    practiceTotal: null,
    reason: "Explained mark and sweep, but not when a minor collection runs.",
  },
] as const;
/** The sample ReviewItems in the shape of the product's review queue, dated from today. */
export function sampleReviewQueue(today: string): ReviewQueue {
  return {
    today,
    timeZone: "UTC",
    due: sampleReviews.map((r, i) => ({
      topicId: "t" + r.ordinal,
      title: r.title,
      level: r.level,
      box: r.box,
      dueAt: sampleDay(today, r.overdue ? i - 2 : 0),
      hasQuiz: r.questions > 0,
      ...sampleReviewNotes[i]!,
    })),
    upcoming: sampleUpcoming.map((r) => ({
      topicId: "t" + r.ordinal,
      title: r.title,
      level: r.level,
      box: r.box,
      dueAt: sampleDay(today, r.days),
      hasQuiz: r.questions > 0,
      lastResult: "strong",
      practiceCorrect: r.questions || null,
      practiceTotal: r.questions || null,
      reason: null,
    })),
  };
}

// Reviews
/** The Practice Quiz of the first due sample Topic. `correct` stands in for the server's scoring. */
export const samplePracticeQuestions = [
  {
    variants: [
      { prompt: "A promise is already fulfilled. How many times does awaiting it yield?" },
    ],
    prompt:
      "How many times does `await` yield to the microtask queue when it awaits a native promise?",
    options: ["Never", "Once", "Three times", "It depends on the promise"],
    correct: 1,
    explanation: "Since V8 7.2 an `await` of a native promise takes one microtask tick.",
  },
  {
    prompt: "An `async` function throws before its first `await`. What does the caller get?",
    options: [
      "A synchronous exception",
      "A rejected promise",
      "`undefined`",
      "An unhandled rejection at once",
    ],
    correct: 1,
    explanation:
      "The function body runs inside the promise machinery, so a throw becomes a rejection.",
  },
  {
    prompt: "Which of these keeps the event loop responsive during a long loop?",
    options: [
      "`await null` in every iteration",
      "`await setImmediate` wrapped in a promise",
      "`process.nextTick`",
      "A larger heap",
    ],
    correct: 1,
    explanation:
      "Only a macrotask boundary lets the loop reach the poll phase. Microtasks and `nextTick` run before it.",
  },
  {
    prompt: "What does `Promise.all` do when one input rejects?",
    options: [
      "Waits for the rest, then rejects",
      "Rejects at once and cancels the rest",
      "Rejects at once; the rest keep running",
      "Resolves with partial results",
    ],
    correct: 2,
    explanation:
      "Promises are not cancellable. The other operations continue and their results are dropped.",
  },
  {
    prompt: "Where does the stack trace of a rejected `async` function begin?",
    options: [
      "At the original call site, always",
      "At the last `await` that resumed",
      "At `main`",
      "It has no stack",
    ],
    correct: 1,
    explanation:
      "After a suspension the synchronous stack is gone. Async stack traces rebuild it from the await chain.",
  },
];

/** ReviewItems in each Review Box, 0 to 4. */
export const sampleBoxes = [
  { count: 1, due: 1 },
  { count: 2, due: 1 },
  { count: 3, due: 2 },
  { count: 1, due: 0 },
  { count: 2, due: 0 },
];

export const sampleWeek = [
  { day: "Wed", date: 25, count: 4, today: true },
  { day: "Thu", date: 26, count: 0 },
  { day: "Fri", date: 27, count: 1 },
  { day: "Sat", date: 28, count: 1 },
  { day: "Sun", date: 29, count: 0 },
  { day: "Mon", date: 30, count: 0 },
  { day: "Tue", date: 1, count: 1 },
];

/** Topics at each Mastery level, 0 to 4, across all Tracks. */
export const sampleMasteryCounts = [9, 5, 7, 4, 2];

export const sampleTracks = [
  {
    language: "en",
    id: "node",
    title: "Node.js runtime internals",
    topics: 12,
    complete: 6,
    levels: [4, 3, 3, 2, 2, 1, 0, 2, 0, 1, 0, 0],
    updated: "today",
  },
  {
    language: "en",
    id: "pg",
    title: "PostgreSQL for backend engineers",
    topics: 9,
    complete: 2,
    levels: [3, 2, 1, 1, 0, 0, 0, 0, 0],
    updated: "3 days ago",
  },
  {
    language: "ru",
    id: "go",
    title: "Go concurrency",
    topics: 6,
    complete: 0,
    levels: [0, 0, 0, 0, 0, 0],
    updated: "last week",
  },
];

// Dashboard
export const sampleTrackRows: TrackRow[] = sampleTracks.map((track) => ({
  trackId: track.id,
  title: track.title,
  language: track.language,
  to: screenPath("track"),
  levels: track.levels,
  completed: track.complete,
  total: track.topics,
  percent: Math.floor((100 * track.complete) / track.topics),
}));
const sampleObservations: (Omit<ProgressData["activity"][number], "at"> & { days: number })[] = [
  { id: "a1", kind: "Grill verdict", title: "Event loop phases", detail: "strong", days: 0 },
  { id: "a2", kind: "Mastery", title: "Timers and scheduling", detail: null, days: 0 },
  {
    id: "a3",
    kind: "Quiz attempt",
    title: "When does a timer actually run?",
    detail: null,
    days: -1,
  },
  {
    id: "a4",
    kind: "Lesson read",
    title: "When does a timer actually run?",
    detail: null,
    days: -1,
  },
  { id: "a5", kind: "Review result", title: "MVCC and snapshots", detail: "weak", days: -3 },
];
/** The latest sample Activity, dated from today. */
export function sampleActivity(today: string): ProgressData["activity"] {
  return sampleObservations.map(({ days, ...item }) => ({ ...item, at: sampleDay(today, days) }));
}

export const sampleProfile = {
  name: "Alice Petrova",
  login: "alice",
  bio: "Backend engineer. Node.js, PostgreSQL, a little Go.",
  stack: ["TypeScript", "Node.js", "PostgreSQL", "Kubernetes"],
  grade: "senior" as const,
  joined: "March 2026",
};

export const sampleCode = `type Verdict = "strong" | "partial" | "weak";

// Count a Topic after reading its Lessons.
export function isComplete(lessons: number, read: number): boolean {
  return lessons > 0 && read === lessons;
}

const order: string[] = [];
setTimeout(() => order.push("timer"), 0);
await Promise.resolve().then(() => order.push("promise job"));
console.log(order.join(" → ")); // promise job
`;

export const sampleMcpUrl = "https://startodel.com/mcp";
export const sampleToken = "stm_4f1c9a7be2d04c6f8a3b5d1e7c9f2a6b";

// Settings
export const sampleTokens: McpTokenRow[] = [
  {
    id: "k1",
    name: "Laptop · editor agent",
    clientName: "Study Desk",
    clientVersion: "2.1.4",
    prefix: "stm_4f1c",
    createdAt: "2026-11-12T09:30:00.000Z",
    lastUsedAt: "2026-11-28T08:12:00.000Z",
    revokedAt: null,
  },
  {
    id: "k2",
    name: "Terminal agent",
    clientName: null,
    clientVersion: null,
    prefix: "stm_9b02",
    createdAt: "2026-10-03T14:05:00.000Z",
    lastUsedAt: null,
    revokedAt: null,
  },
];
export const sampleConnections = [
  {
    id: "sample",
    name: "ChatGPT",
    host: "chatgpt.com",
    createdAt: "2026-11-20",
    clientName: "Study Bridge",
    clientVersion: "1.9",
    lastActiveAt: "2026-11-28T10:00:00Z",
  },
  {
    id: "grok",
    name: "Cursor",
    host: "www.cursor.com",
    createdAt: "2026-11-22",
    clientName: "Study Bridge",
    clientVersion: "1.9",
    lastActiveAt: "2026-11-28T14:42:00Z",
  },
];
export const sampleConnectAgents = [
  {
    id: "grok",
    via: "oauth" as const,
    clientName: "Grok Bot",
    clientVersion: "1.4.2",
    lastActiveAt: "2026-11-28T10:00:00.000Z",
    label: "Grok Bot",
    host: "www.cursor.com",
    createdAt: "2026-11-20",
  },
];

const publicPitch =
  "From the call stack to production profiling: how Node.js schedules work, manages memory and where latency comes from.";

export const samplePublicTrack = {
  audience:
    "For developers who write asynchronous JavaScript and are learning to diagnose runtime delays.",
  language: "en",
  sources: sampleTrack.sources,
  title: "Node.js runtime internals",
  slug: "node-runtime-internals",
  owner: { login: "alice", name: "Alice Petrova" },
  description:
    publicPitch +
    "\n\nFollow a request from the first JavaScript frame to the runtime work that delays a response. Use a running service to connect each mechanism to a measurement.\n\n- Trace a delayed callback through the event loop.\n- Read a heap snapshot and identify what keeps an object alive.",
  createdAt: "2026-11-02",
  updatedAt: "2026-11-18",
};

/** Companion material for the Topics on the public outline, in the same order. */
export const sampleSyllabus = [
  {
    summary: "A stack frame holds the state of a single function call.",
    lessons: ["Inside a stack frame", "Name lookup and scope", "Reading a stack trace"],
  },
  {
    summary: "Event loop phases determine which callbacks run next.",
    lessons: ["Polling for I/O", "The check phase", "Closing handles", "Tracing a loop iteration"],
  },
  {
    summary: "Microtasks run before the event loop picks up its next task.",
    lessons: ["Promise reactions", "Draining the microtask queue", "Recognising starvation"],
  },
  {
    summary: timerSummary,
    lessons: sampleTopicLessons.map((lesson) => lesson.title),
  },
  {
    summary: "An async function can yield while it waits for a promise.",
    lessons: ["Suspending at await", "Rejection and unwinding"],
  },
  {
    summary: "Backpressure lets a slow consumer regulate a stream.",
    lessons: ["Reading in chunks", "Waiting for drain", "Building a pipeline"],
  },
  {
    summary: "Worker threads keep long computations off the event loop.",
    lessons: ["Starting a worker", "Transferring a buffer"],
  },
  {
    summary: "Object lifetimes affect the cost of garbage collection.",
    lessons: ["Young and old space", "Marking reachable objects", "Measuring a pause"],
  },
  {
    summary: "A retaining path explains why an object stays in memory.",
    lessons: ["Comparing snapshots", "Following a retaining path"],
  },
  {
    summary: "Objects with the same shape can share a fast property lookup.",
    lessons: ["Shape transitions", "Monomorphic call sites"],
  },
  {
    summary: "Frequently executed functions qualify for more expensive optimizations.",
    lessons: [],
  },
  { summary: "A CPU profile shows where a running service spends its time.", lessons: [] },
].map(({ summary, lessons }, i) => ({
  slug: sampleTopics[i]!.id,
  title: sampleTopics[i]!.title,
  summary,
  lessons: lessons.map((title, j) => ({
    id: sampleTopics[i]!.id + "-" + (j + 1),
    title,
    effort: { minutes: 6 + ((i * 3 + j * 2) % 7), questions: 2 + (j % 2), exercises: j ? 0 : 1 },
  })),
}));

export const sampleProgramme = sampleSyllabus.flatMap(({ slug, lessons }, i) =>
  lessons.map((lesson, j) => ({
    id: lesson.id,
    topicId: slug,
    title: lesson.title,
    read: j < sampleTopics[i]!.read,
  })),
);

export const samplePublicTracks = [
  {
    language: "en",
    slug: "node-runtime-internals",
    title: "Node.js runtime internals",
    description: publicPitch,
    topics: 12,
    lessons: 27,
    updated: "2 days ago",
  },
  {
    language: "en",
    slug: "postgres-for-backend",
    title: "PostgreSQL for backend engineers",
    description:
      "MVCC, indexes, the planner and what to check before a migration reaches production.",
    topics: 9,
    lessons: 18,
    updated: "last week",
  },
  {
    language: "ru",
    slug: "go-concurrency",
    title: "Go concurrency",
    description:
      "Goroutines, channels and the scheduler, with the failure modes that reach production.",
    topics: 6,
    lessons: 4,
    updated: "last month",
  },
];

export const sampleGrills = [
  {
    id: "g3",
    title: "Node.js runtime internals · round 3",
    status: "open",
    createdAt: "2026-11-25T12:00:00Z",
  },
  {
    id: "g2",
    title: "Node.js runtime internals · round 2",
    status: "finished",
    createdAt: "2026-11-18T12:00:00Z",
  },
  {
    id: "g1",
    title: "PostgreSQL · MVCC",
    status: "finished",
    createdAt: "2026-11-09T12:00:00Z",
  },
] as const;
