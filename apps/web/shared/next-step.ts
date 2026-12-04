export function primaryReviewCount(total: number, secondaryReview: { count: number } | null) {
  return total - (secondaryReview?.count ?? 0);
}
