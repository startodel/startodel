/**
 * Study time in the words of a readout. Under an hour and a half it is minutes, rounded to five
 * once the number is large enough for that to read as an estimate. Above that it is hours to
 * the nearest half.
 */
export function useStudyTime() {
  const { t, n } = useI18n();
  return (minutes: number) => {
    const hours = minutes >= 90;
    const amount = hours
      ? Math.round(minutes / 30) / 2
      : minutes >= 20
        ? Math.round(minutes / 5) * 5
        : minutes;
    const unit = hours ? t("public.time.hours") : t("public.time.minutes");
    return { value: "≈" + n(amount), unit, text: "≈ " + n(amount) + " " + unit };
  };
}
