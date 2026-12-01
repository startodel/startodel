import type { AccessGrant, AccessPending, SyllabusTopic } from "../../../ui-types/access";
import type { AgentFitSignal, AgentFitState } from "../../../ui-types/agent";
import type {
  CohortLearner,
  CohortSummary,
  DropOffItem,
  FunnelStep,
  LearnerChange,
  LearnerCounts,
  MasteryTopic,
} from "../../../ui-types/analytics";
import type { LeaderboardPeriod, LeaderboardRow, PointsBreakdown } from "../../../ui-types/ranking";
import { screenPath } from "../sample";

/**
 * Sample data for the planned components about people: the connected agent, comments, access,
 * analytics and points. One Track about PostgreSQL runs through all of it. Nothing here is read
 * from or written to the database.
 */
type Localized<T> = { ru: T; en: T };

function usePick() {
  const { locale } = useI18n();
  return <T>(value: Localized<T>): T => (locale.value === "ru" ? value.ru : value.en);
}

/** Dates count back from the day the page is rendered, so the sample never looks stale. */
function useDaysAgo() {
  const today = useState("planned-people-day", () => new Date().toISOString().slice(0, 10));
  return (days: number, hour = 9) =>
    new Date(Date.parse(today.value) - days * 86400000 + hour * 3600000).toISOString();
}

export const sampleAgentFit: Record<
  AgentFitState,
  { result: AgentFitState; signals?: Partial<Record<AgentFitSignal, AgentFitState>> }
> = {
  good: {
    result: "good",
    signals: { guide: "good", tools: "good", variety: "good", evidence: "good" },
  },
  attention: {
    result: "attention",
    signals: { guide: "good", tools: "good", variety: "attention", evidence: "attention" },
  },
  poor: {
    result: "poor",
    signals: { guide: "poor", tools: "attention", variety: "poor", evidence: "unknown" },
  },
  unknown: { result: "unknown" },
};

const track = {
  title: { ru: "PostgreSQL для бэкенд-разработчиков", en: "PostgreSQL for backend engineers" },
  author: "sergey-p",
  topics: [
    {
      title: { ru: "Как PostgreSQL выполняет запрос", en: "How PostgreSQL runs a query" },
      lessons: [
        { ru: "Путь запроса: от текста до плана", en: "From SQL text to a plan" },
        { ru: "Последовательное чтение и стоимость", en: "Sequential scans and cost" },
        { ru: "Что планировщик знает о таблице", en: "What the planner knows about a table" },
      ],
    },
    {
      title: { ru: "Чтение EXPLAIN", en: "Reading EXPLAIN" },
      lessons: [
        { ru: "Как читать дерево плана", en: "Reading a plan tree" },
        { ru: "EXPLAIN ANALYZE и реальное время", en: "EXPLAIN ANALYZE and actual time" },
        { ru: "Оценки строк и реальность", en: "Row estimates versus reality" },
      ],
    },
    {
      title: { ru: "Индексы B-дерева", en: "B-tree indexes" },
      lessons: [
        { ru: "Как устроено B-дерево", en: "Inside a B-tree" },
        { ru: "Index Scan и Index Only Scan", en: "Index Scan and Index Only Scan" },
        { ru: "Когда индекс не помогает", en: "When an index does not help" },
      ],
    },
    {
      title: { ru: "Составные и частичные индексы", en: "Composite and partial indexes" },
      lessons: [
        { ru: "Порядок столбцов в составном индексе", en: "Column order in a composite index" },
        { ru: "Частичные индексы", en: "Partial indexes" },
      ],
    },
    {
      title: { ru: "Соединения таблиц", en: "Join strategies" },
      lessons: [
        { ru: "Nested Loop", en: "Nested Loop" },
        { ru: "Hash Join и work_mem", en: "Hash Join and work_mem" },
        { ru: "Merge Join", en: "Merge Join" },
      ],
    },
    {
      title: { ru: "Транзакции и MVCC", en: "Transactions and MVCC" },
      lessons: [
        { ru: "Снимки и версии строк", en: "Snapshots and row versions" },
        { ru: "Долгие транзакции и раздувание таблиц", en: "Long transactions and table bloat" },
      ],
    },
  ],
};
const lessonPath = screenPath("lesson");

export function useSampleAccess() {
  const pick = usePick();
  const daysAgo = useDaysAgo();
  const title = computed(() => pick(track.title));
  const previews = new Set(["1-1", "1-2", "2-1"]);
  const syllabus = (granted: boolean) =>
    track.topics.map<SyllabusTopic>((topic, i) => ({
      id: String(i + 1),
      title: pick(topic.title),
      lessons: topic.lessons.map((lesson, j) => {
        const id = `${i + 1}-${j + 1}`;
        const open = granted || previews.has(id);
        return {
          id,
          title: pick(lesson),
          to: open ? lessonPath : undefined,
          locked: !open,
          preview: !granted && open,
          // A learner with access has read the first Topic and a half.
          read: granted ? i * 3 + j < 5 : undefined,
        };
      }),
    }));
  const visitor = computed(() => syllabus(false));
  const learner = computed(() => syllabus(true));
  const requests = computed<AccessPending[]>(() => [
    {
      id: "r1",
      learner: { handle: "anna-b" },
      message: pick({
        ru: "Два года пишу бэкенд на Go. Хочу наконец понимать планы запросов, а не гадать по ним.",
        en: "Two years of backend work in Go. I want to read query plans instead of guessing at them.",
      }),
      requestedAt: daysAgo(1),
    },
    {
      id: "r2",
      learner: { handle: "oleg-s" },
      message: pick({
        ru: "Готовлюсь к собеседованию, нужен системный разбор индексов.",
        en: "Preparing for an interview and need a systematic walk through indexes.",
      }),
      requestedAt: daysAgo(2),
    },
    { id: "r3", learner: { handle: "pavel-z" }, requestedAt: daysAgo(4) },
  ]);
  const grants = computed<AccessGrant[]>(() => [
    { id: "g1", learner: { handle: "mira" }, grantedAt: daysAgo(21), lastActiveAt: daysAgo(0) },
    { id: "g2", learner: { handle: "dkim" }, grantedAt: daysAgo(18), lastActiveAt: daysAgo(2) },
    { id: "g3", learner: { handle: "nastya-v" }, grantedAt: daysAgo(14), lastActiveAt: daysAgo(1) },
    { id: "g4", learner: { handle: "lev" }, grantedAt: daysAgo(9), lastActiveAt: daysAgo(3) },
    { id: "g5", learner: { handle: "tim-r" }, grantedAt: daysAgo(6), lastActiveAt: null },
  ]);
  const message = computed(() =>
    pick({
      ru: "Перехожу с MySQL, хочу разобраться с планировщиком.",
      en: "Moving over from MySQL and want to understand the planner.",
    }),
  );
  return { title, visitor, learner, requests, grants, message, daysAgo };
}

/** 128 learners started the sample Track. Every number below is drawn from that cohort. */
const cohort = {
  reached: [128, 112, 97, 62, 51, 38],
  mastery: [
    [6, 22, 48, 37, 15],
    [18, 26, 44, 30, 10],
    [34, 31, 37, 20, 6],
    [67, 24, 22, 11, 4],
    [78, 19, 19, 9, 3],
    [91, 14, 14, 7, 2],
  ],
  median: [2, 2, 1, 0, 0, 0],
  quiz: [0.86, 0.74, 0.69, 0.41, 0.63, 0.58],
  exercise: [0.72, 0.61, 0.55, 0.29, 0.38, null],
};

export function useSampleAnalytics() {
  const pick = usePick();
  const daysAgo = useDaysAgo();
  const trackPath = screenPath("track");
  const counts: LearnerCounts = { started: 128, active7: 41, active30: 86, completed: 29 };
  const change: LearnerChange = { started: 14, active7: 5, active30: -3, completion: 2 };
  const funnel = computed<FunnelStep[]>(() =>
    track.topics.map((topic, i) => ({
      id: String(i + 1),
      title: pick(topic.title),
      learners: cohort.reached[i]!,
      to: trackPath,
    })),
  );
  const mastery = computed<MasteryTopic[]>(() =>
    track.topics.map((topic, i) => ({
      id: String(i + 1),
      title: pick(topic.title),
      counts: cohort.mastery[i]!,
      median: cohort.median[i]!,
      quizAccuracy: cohort.quiz[i]!,
      exerciseCompletion: cohort.exercise[i]!,
      to: trackPath,
    })),
  );
  const weakSpots = computed<DropOffItem[]>(() => [
    {
      id: "4-1",
      ref: { topic: 4, lesson: 1 },
      title: pick(track.topics[3]!.lessons[0]!),
      to: lessonPath,
      signals: [
        { type: "dropoff", value: 0.34 },
        { type: "accuracy", value: 0.41 },
        { type: "comments", value: 9 },
      ],
      reading: pick({
        ru: "Треть учеников бросает трек на этом уроке, а в тесте ошибается больше половины.",
        en: "A third of the learners leave the Track at this Lesson, and more than half fail its Quiz.",
      }),
    },
    {
      id: "2-3",
      ref: { topic: 2, lesson: 3 },
      title: pick(track.topics[1]!.lessons[2]!),
      to: lessonPath,
      signals: [{ type: "accuracy", value: 0.48 }],
      reading: pick({
        ru: "Урок дочитывают, но тест после него проходит только половина.",
        en: "Learners finish the Lesson, but only half of them pass the Quiz after it.",
      }),
    },
    {
      id: "5-2",
      ref: { topic: 5, lesson: 2 },
      title: pick(track.topics[4]!.lessons[1]!),
      to: lessonPath,
      signals: [
        { type: "dropoff", value: 0.21 },
        { type: "comments", value: 7 },
      ],
      reading: pick({
        ru: "Каждый пятый останавливается здесь. В комментариях просят пример с work_mem.",
        en: "One learner in five stops here. The comments ask for an example with work_mem.",
      }),
    },
  ]);
  const learner = (handle: string, read: number, level: number, days: number): CohortLearner => ({
    id: handle,
    handle,
    read,
    lessons: 16,
    mastery: level,
    lastActiveAt: daysAgo(days),
  });
  const learners = computed(() => [
    learner("mira", 16, 3, 0),
    learner("dkim", 14, 3, 2),
    learner("nastya-v", 12, 2, 1),
    learner("lev", 9, 2, 3),
    learner("tim-r", 9, 1, 6),
    learner("ilya-k", 7, 1, 4),
    learner("anna-b", 5, 1, 9),
    learner("oleg-s", 3, 0, 12),
    learner("vera-m", 2, 0, 20),
    learner("pavel-z", 1, 0, 31),
  ]);
  const summary: CohortSummary = { learners: 128, progress: 0.46, mastery: 1 };
  return { counts, change, funnel, mastery, weakSpots, learners, summary };
}

const ranking: [handle: string, points: number, move: number | null][] = [
  ["mira", 460, 0],
  ["dkim", 415, 2],
  ["nastya-v", 390, -1],
  ["lev", 320, 1],
  ["tim-r", 285, -2],
  ["ilya-k", 240, null],
  ["anna-b", 215, 3],
  ["oleg-s", 190, 0],
  ["vera-m", 170, -1],
  ["pavel-z", 150, 1],
];
// A longer period has more points on the same ranking. The sample keeps the order.
const periodScale: Record<LeaderboardPeriod, number> = { week: 1, month: 4, all: 11 };

export function useSamplePoints() {
  const profile = screenPath("public-profile");
  const breakdown: PointsBreakdown = { lessons: 520, quizzes: 360, grills: 240, reviews: 120 };
  const points = { total: 1240, week: 180, breakdown };
  const board = (period: LeaderboardPeriod) =>
    ranking.map<LeaderboardRow>(([handle, earned, move], i) => ({
      id: handle,
      rank: i + 1,
      handle,
      points: earned * periodScale[period],
      move,
      to: profile,
    }));
  const outside: LeaderboardRow = {
    id: "sergey-p",
    rank: 27,
    handle: "sergey-p",
    points: 64,
    move: 4,
  };
  return { points, board, outside };
}
