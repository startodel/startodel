/** The Owner's review queue, refetching when the learner time zone becomes known. */
export function useReviewQueue() {
  const result = useFetch("/api/reviews", { key: "reviews" });
  refreshWhenTimeZoneArrives(() => result.refresh());
  return result;
}
