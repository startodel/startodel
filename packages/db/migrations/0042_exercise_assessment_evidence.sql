ALTER TABLE "exercise_attempts" ADD COLUMN "submission_id" uuid;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD COLUMN "exercise_hash" text;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD COLUMN "feedback" text;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD COLUMN "assessment_method" text;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD COLUMN "evidence" text;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD COLUMN "assessed_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "exercise_attempts_owner_submission" ON "exercise_attempts" USING btree ("user_id","submission_id") WHERE "exercise_attempts"."submission_id" is not null;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD CONSTRAINT "exercise_attempts_assessment_method" CHECK ("exercise_attempts"."assessment_method" in ('self','agent_review','test_execution'));