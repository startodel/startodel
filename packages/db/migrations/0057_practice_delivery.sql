ALTER TABLE "review_results" ADD COLUMN "submission_id" uuid;--> statement-breakpoint
ALTER TABLE "review_results" ADD COLUMN "receipt" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "review_results_delivery_idx" ON "review_results" USING btree ("user_id","topic_id","submission_id") WHERE "review_results"."submission_id" is not null;