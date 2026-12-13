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
    leftAt: null,
    revokedAt: null,
    startedAt: "2026-12-01",
    read: 2 - i,
    lessons: 2,
    topicsComplete: i === 0 ? 1 : 0,
    completed: i === 0,
    mastery: 2 - i,
    practice:
      i === 0
        ? { completed: 1, total: 1, status: "verified" as const }
        : { completed: 0, total: 1, status: "not-started" as const },
    lastActiveAt: "2026-12-04",
  }));
  const quizTotals = {
    reasks: 2,
    recovered: 1,
    recoveredRate: 0.5,
    firstAttempts: 3,
    chosenAttempts: 2,
    correct: 1,
    accuracy: 0.5,
    unknown: 1,
    confidentWrong: 1,
    dontKnowRate: 1 / 3,
    confidentWrongRate: 0.5,
  };
  const overview: TrackAnalytics = {
    counts: { learners: 3, started: 3, active7: 3, active30: 3, completed: 1 },
    learners,
    quizTotals,
    topics: [
      {
        id: "plans",
        title: topic,
        learners: 3,
        counts: [1, 1, 1, 0, 0],
        median: 1,
        quizAccuracy: 0.5,
        exerciseCompletion: 2 / 3,
        practice: { completed: 1, total: 3, status: "partial" },
      },
    ],
    questions: [
      {
        lessonId: "cost",
        topicId: "plans",
        blockId: "estimate",
        index: 0,
        prompt,
        ...quizTotals,
        wrongOption: wrong,
        outdated: 1,
      },
    ],
    outdated: 1,
  };
  const detail: LearnerAnalytics = {
    learner: learners[0]!,
    topics: [
      {
        title: topic,
        id: "plans",
        read: 2,
        lessons: 2,
        mastery: 2,
        practice: learners[0]!.practice,
      },
    ],
    answers: [
      {
        id: "a",
        lesson: topic,
        index: 0,
        prompt,
        chosen: wrong,
        choice: 0,
        correct: false,
        reaskCorrect: true,
        unknown: false,
        confidence: "sure",
        context: "practice",
        outdated: false,
        at: "2026-12-03",
      },
    ],
    exercises: [
      {
        id: "scan",
        lesson: topic,
        blockId: "cost",
        answer: wrong,
        assessment: "not-yet",
        feedback: t("analyticsSample.feedback"),
        assessmentMethod: "agent_review",
        evidence: t("analyticsSample.evidence"),
        at: "2026-12-03T11:00:00Z",
        assessedAt: "2026-12-03T11:05:00Z",
        versionStatus: "outdated",
        outdated: true,
      },
    ],
    grills: [],
    reviews: [],
  };
  return { overview, detail };
}
