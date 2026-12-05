ALTER TABLE "review_results" ADD COLUMN "practice_correct" integer;--> statement-breakpoint
ALTER TABLE "review_results" ADD COLUMN "practice_total" integer;--> statement-breakpoint
ALTER TABLE "review_results" ADD CONSTRAINT "review_results_practice_score" CHECK (("review_results"."practice_correct" is null and "review_results"."practice_total" is null) or
      ("review_results"."practice_correct" is not null and "review_results"."practice_total" is not null and "review_results"."practice_total">0 and "review_results"."practice_correct" between 0 and "review_results"."practice_total"));
--> statement-breakpoint
UPDATE review_results r SET practice_correct=i.practice_correct,practice_total=i.practice_total
FROM review_items i
WHERE r.user_id=i.user_id AND r.topic_id=i.topic_id AND r.created_at=i.last_reviewed_at
  AND r.verdict=i.last_result AND i.practice_total IS NOT NULL;
