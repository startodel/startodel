ALTER TABLE "quiz_attempts" ADD COLUMN "submission_id" uuid;--> statement-breakpoint
ALTER TABLE "quiz_attempts" ADD COLUMN "submission_result" jsonb;--> statement-breakpoint
CREATE UNIQUE INDEX "quiz_attempts_owner_submission" ON "quiz_attempts" USING btree ("user_id","submission_id") WHERE "quiz_attempts"."submission_id" is not null;--> statement-breakpoint
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_submission_result" CHECK (("quiz_attempts"."submission_id" is null) = ("quiz_attempts"."submission_result" is null));