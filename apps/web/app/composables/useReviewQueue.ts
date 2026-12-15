import { calendarDay, startOfNextLocalDay } from "@startodel/core";

export function useReviewQueue() {
  const key = "reviews";
  const result = useFetch("/api/reviews", { key });
  refreshOnQueueDay(key, () => result.data.value);
  return result;
}

export function refreshOnQueueDay(
  key: string,
  read: () => { today: string; timeZone: string } | null | undefined,
) {
  const timeZone = useLearnerTimeZone();
  let timer: number | undefined;

  function syncDay() {
    window.clearTimeout(timer);
    if (document.visibilityState !== "visible") return;
    const now = new Date();
    const zone = timeZone.value;
    const queue = read();
    if (queue?.timeZone !== zone || queue.today !== calendarDay(now, zone)) {
      // Wait for hydration before replacing the SSR queue and its Dashboard count.
      void refreshNuxtData([key, dashboardKey]);
    }
    timer = window.setTimeout(syncDay, startOfNextLocalDay(now, zone).getTime() - Date.now());
  }

  onMounted(() => {
    watch(timeZone, syncDay, { immediate: true });
    document.addEventListener("visibilitychange", syncDay);
    window.addEventListener("focus", syncDay);
  });
  onUnmounted(() => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", syncDay);
    window.removeEventListener("focus", syncDay);
  });
}
