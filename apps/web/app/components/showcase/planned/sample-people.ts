import type { AccessGrant, AccessPending, SyllabusTopic } from "../../../ui-types/access";
import type { AgentFitSignal, AgentFitState } from "../../../ui-types/agent";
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
