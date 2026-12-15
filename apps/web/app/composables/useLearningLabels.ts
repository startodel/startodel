export function useLearningLabels() {
  const { t } = useI18n();
  const difficulty = computed(() => ({
    easy: t("practiceQueue.easy"),
    medium: t("practiceQueue.medium"),
    hard: t("practiceQueue.hard"),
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
