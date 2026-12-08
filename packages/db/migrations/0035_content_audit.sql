CREATE TABLE "audit_runs" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"owner_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"connection_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "audit_runs_owner_id_id_unique" UNIQUE("owner_id","id")
);
--> statement-breakpoint
CREATE TABLE "block_audits" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"run_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"block_id" text NOT NULL,
	"block_hash" text NOT NULL,
	"level" text NOT NULL,
	"category" text,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "block_audits_run_id_lesson_id_block_id_unique" UNIQUE("run_id","lesson_id","block_id"),
	CONSTRAINT "block_audits_hash" CHECK ("block_audits"."block_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "block_audits_level" CHECK ("block_audits"."level" in ('green','yellow','red')),
	CONSTRAINT "block_audits_category" CHECK ("block_audits"."category" in ('facts','code','fluff','gaps')),
	CONSTRAINT "block_audits_feedback" CHECK ("block_audits"."level" = 'green' or ("block_audits"."category" is not null and "block_audits"."comment" is not null and "block_audits"."comment" ~ '[^[:space:]]'))
);
--> statement-breakpoint
ALTER TABLE "audit_runs" ADD CONSTRAINT "audit_runs_owner_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("owner_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_runs" ADD CONSTRAINT "audit_runs_owner_id_connection_id_oauth_connections_user_id_id_fk" FOREIGN KEY ("owner_id","connection_id") REFERENCES "public"."oauth_connections"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_audits" ADD CONSTRAINT "block_audits_owner_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("owner_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "block_audits" ADD CONSTRAINT "block_audits_owner_id_run_id_audit_runs_owner_id_id_fk" FOREIGN KEY ("owner_id","run_id") REFERENCES "public"."audit_runs"("owner_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_runs_track_idx" ON "audit_runs" USING btree ("owner_id","track_id");--> statement-breakpoint
CREATE INDEX "block_audits_latest_idx" ON "block_audits" USING btree ("owner_id","lesson_id","block_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "quiz_attempts_authored_block_idx" ON "quiz_attempts" USING btree ("lesson_owner_id","lesson_id","block_id");