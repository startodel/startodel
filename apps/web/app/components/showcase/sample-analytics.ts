import type { TrackAnalytics, LearnerAnalytics } from "../../ui-types/analytics";

export function useSampleAnalytics() {
  const { t } = useI18n();
  const topic = t("analyticsSample.topic");
  const prompt = t("analyticsSample.prompt");
  const wrong = t("analyticsSample.wrong");
  const learners = ["mira", "dkim", "lev"].map((handle, i) => ({
    id: handle,
    handle,
    avatarUrl: null,
    mapped: true,
    forkedAt: "2026-12-01",
    read: 2 - i,
    lessons: 2,
    topicsComplete: i === 0 ? 1 : 0,
    completed: i === 0,
    mastery: 2 - i,
    lastActiveAt: i === 2 ? null : "2026-12-04",
  }));
  const overview: TrackAnalytics = {
    counts: { forks: 3, started: 2, active7: 2, active30: 2, completed: 1 },
    learners,
    topics: [
      {
        id: "plans",
        title: topic,
        learners: 2,
        counts: [1, 1, 1, 0, 0],
        median: 1,
        quizAccuracy: 0.5,
        exerciseCompletion: null,
      },
    ],
    questions: [
      {
        lessonId: "cost",
        topicId: "plans",
        blockId: "estimate",
        index: 0,
        prompt,
        correct: 1,
        firstAttempts: 2,
        wrongOption: wrong,
        outdated: 1,
      },
    ],
    outdated: 1,
  };
  function lessonSnapshot(code: string) {
    return JSON.stringify(
      {
        title: topic,
        terms: [],
        blocks: [{ id: "plan", type: "code", title: topic, language: "sql", code }],
        summary: null,
      },
      null,
      4,
    );
  }
  const detail: LearnerAnalytics = {
    learner: learners[0]!,
    topics: [{ title: topic, id: "plans", read: 2, lessons: 2, mastery: 2 }],
    answers: [
      {
        id: "a",
        lesson: topic,
        index: 0,
        prompt,
        chosen: wrong,
        choice: 0,
        correct: false,
        context: "lesson",
        outdated: false,
        at: "2026-12-03",
      },
    ],
    exercises: [],
    grills: [],
    reviews: [],
    changes: [
      {
        id: "notes",
        title: topic,
        added: false,
        before: lessonSnapshot("EXPLAIN SELECT id FROM orders;"),
        after: lessonSnapshot("EXPLAIN ANALYZE SELECT id FROM orders;"),
      },
    ],
  };
  return { overview, detail };
}
