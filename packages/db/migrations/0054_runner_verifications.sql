CREATE TABLE "runner_verifications" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"owner_id" uuid NOT NULL,
	"target_kind" text NOT NULL,
	"lesson_id" uuid,
	"block_id" text,
	"track_id" uuid,
	"exercise_id" uuid,
	"content_hash" text NOT NULL,
	"status" text NOT NULL,
	"details" jsonb,
	"verified_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "runner_verifications_target" UNIQUE NULLS NOT DISTINCT("owner_id","target_kind","lesson_id","block_id","exercise_id"),
	CONSTRAINT "runner_verifications_shape" CHECK (("runner_verifications"."target_kind" = 'code_block_output' and "runner_verifications"."lesson_id" is not null and "runner_verifications"."block_id" is not null and "runner_verifications"."track_id" is null and "runner_verifications"."exercise_id" is null) or ("runner_verifications"."target_kind" = 'track_exercise' and "runner_verifications"."lesson_id" is null and "runner_verifications"."block_id" is null and "runner_verifications"."track_id" is not null and "runner_verifications"."exercise_id" is not null)),
	CONSTRAINT "runner_verifications_status" CHECK ("runner_verifications"."status" in ('passed','failed')),
	CONSTRAINT "runner_verifications_hash" CHECK ("runner_verifications"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "runner_verifications" ADD CONSTRAINT "runner_verifications_owner_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("owner_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runner_verifications" ADD CONSTRAINT "runner_verifications_exercise_fk" FOREIGN KEY ("owner_id","track_id","exercise_id") REFERENCES "public"."track_exercises"("user_id","track_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "runner_verifications_lesson_idx" ON "runner_verifications" USING btree ("owner_id","lesson_id");--> statement-breakpoint
CREATE INDEX "runner_verifications_track_idx" ON "runner_verifications" USING btree ("owner_id","track_id");