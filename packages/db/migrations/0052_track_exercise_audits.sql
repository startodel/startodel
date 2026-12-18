CREATE TABLE "track_exercise_audits" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"run_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"block_hash" text NOT NULL,
	"level" text NOT NULL,
	"category" text,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "track_exercise_audits_run_id_exercise_id_unique" UNIQUE("run_id","exercise_id"),
	CONSTRAINT "track_exercise_audits_hash" CHECK ("track_exercise_audits"."block_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "track_exercise_audits_level" CHECK ("track_exercise_audits"."level" in ('green','yellow','red')),
	CONSTRAINT "track_exercise_audits_category" CHECK ("track_exercise_audits"."category" in ('facts','code','fluff','gaps','clarity')),
	CONSTRAINT "track_exercise_audits_feedback" CHECK ("track_exercise_audits"."level" = 'green' or ("track_exercise_audits"."category" is not null and "track_exercise_audits"."comment" is not null and "track_exercise_audits"."comment" ~ '[^[:space:]]'))
);
--> statement-breakpoint
ALTER TABLE "track_exercise_audits" ADD CONSTRAINT "track_exercise_audits_exercise_fk" FOREIGN KEY ("owner_id","track_id","exercise_id") REFERENCES "public"."track_exercises"("user_id","track_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_exercise_audits" ADD CONSTRAINT "track_exercise_audits_run_fk" FOREIGN KEY ("owner_id","run_id") REFERENCES "public"."audit_runs"("owner_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "track_exercise_audits_latest_idx" ON "track_exercise_audits" USING btree ("owner_id","exercise_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);