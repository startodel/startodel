CREATE TABLE "exercise_step_checkpoints" (
	"owner_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"step_key" text NOT NULL,
	"content_hash" text NOT NULL,
	"findings" jsonb NOT NULL,
	"probes" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "exercise_step_checkpoints_owner_id_exercise_id_step_key_pk" PRIMARY KEY("owner_id","exercise_id","step_key"),
	CONSTRAINT "exercise_step_checkpoints_hash" CHECK ("exercise_step_checkpoints"."content_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "track_verification_jobs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"owner_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"status" text NOT NULL,
	"recheck" boolean DEFAULT false NOT NULL,
	"total_code_blocks" integer DEFAULT 0 NOT NULL,
	"completed_code_blocks" integer DEFAULT 0 NOT NULL,
	"total_exercises" integer DEFAULT 0 NOT NULL,
	"completed_exercises" integer DEFAULT 0 NOT NULL,
	"current_target" jsonb,
	"summary" jsonb DEFAULT '{"codeBlocks":{"total":0,"cached":0,"matched":0,"mismatched":0,"notVerified":0,"issues":[]},"exercises":{"total":0,"cached":0,"passed":0,"failed":0,"notVerified":0,"probes":{"rejected":0,"accepted":0,"skipped":0,"inconclusive":0},"findings":[]}}'::jsonb NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"started_at" timestamp with time zone,
	"heartbeat_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "track_verification_jobs_status" CHECK ("track_verification_jobs"."status" in ('queued','running','completed','failed','canceled'))
);
--> statement-breakpoint
ALTER TABLE "exercise_step_checkpoints" ADD CONSTRAINT "exercise_step_checkpoints_exercise_fk" FOREIGN KEY ("owner_id","track_id","exercise_id") REFERENCES "public"."track_exercises"("user_id","track_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_verification_jobs" ADD CONSTRAINT "track_verification_jobs_owner_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("owner_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "track_verification_jobs_active" ON "track_verification_jobs" USING btree ("owner_id","track_id") WHERE "track_verification_jobs"."status" in ('queued','running');--> statement-breakpoint
CREATE INDEX "track_verification_jobs_history" ON "track_verification_jobs" USING btree ("owner_id","track_id","created_at");