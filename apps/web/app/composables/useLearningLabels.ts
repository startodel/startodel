export function useLearningLabels() {
  const { t } = useI18n();
  const difficulty = computed(() => ({
    easy: t("exercisePractice.easy"),
    medium: t("exercisePractice.medium"),
    hard: t("exercisePractice.hard"),
  }));
  const activities = computed(() => ({
    "Lesson read": t("activity.lesson"),
    "Quiz attempt": t("activity.quiz"),
    "Grill answer": t("activity.answer"),
    "Grill verdict": t("activity.verdict"),
    "Review result": t("activity.review"),
    Mastery: t("activity.mastery"),
  }));
  return {
    difficultyLabel: (value: keyof typeof difficulty.value) => difficulty.value[value],
    activityLabel: (kind: keyof typeof activities.value) => activities.value[kind],
    masteryLabel: (level: number) => t(`mastery.level${level}`),
    verdictLabel: (verdict: string) => t(`verdict.${verdict}`),
  };
}
