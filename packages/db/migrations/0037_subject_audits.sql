CREATE TABLE "subject_audits" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"run_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"track_id" uuid,
	"topic_id" uuid,
	"lesson_id" uuid,
	"term_id" text,
	"content_hash" text NOT NULL,
	"level" text NOT NULL,
	"category" text,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "subject_audits_run_target" UNIQUE NULLS NOT DISTINCT("run_id","kind","track_id","topic_id","lesson_id","term_id"),
	CONSTRAINT "subject_audits_target" CHECK (
      num_nonnulls("subject_audits"."track_id", "subject_audits"."topic_id", "subject_audits"."lesson_id") = 1
      and case "subject_audits"."kind"
        when 'track_text' then "subject_audits"."track_id" is not null and "subject_audits"."term_id" is null
        when 'topic_summary' then "subject_audits"."topic_id" is not null and "subject_audits"."term_id" is null
        when 'lesson_summary' then "subject_audits"."lesson_id" is not null and "subject_audits"."term_id" is null
        when 'lesson_term' then "subject_audits"."lesson_id" is not null and "subject_audits"."term_id" is not null and "subject_audits"."term_id" <> ''
        else false end),
	CONSTRAINT "subject_audits_hash" CHECK ("subject_audits"."content_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "subject_audits_level" CHECK ("subject_audits"."level" in ('green','yellow','red')),
	CONSTRAINT "subject_audits_category" CHECK ("subject_audits"."category" in ('facts','code','fluff','gaps')),
	CONSTRAINT "subject_audits_feedback" CHECK ("subject_audits"."level" = 'green' or ("subject_audits"."category" is not null and "subject_audits"."comment" is not null and "subject_audits"."comment" ~ '[^[:space:]]'))
);
--> statement-breakpoint
ALTER TABLE "subject_audits" ADD CONSTRAINT "subject_audits_owner_id_run_id_audit_runs_owner_id_id_fk" FOREIGN KEY ("owner_id","run_id") REFERENCES "public"."audit_runs"("owner_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_audits" ADD CONSTRAINT "subject_audits_owner_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("owner_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_audits" ADD CONSTRAINT "subject_audits_owner_id_topic_id_topics_user_id_id_fk" FOREIGN KEY ("owner_id","topic_id") REFERENCES "public"."topics"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_audits" ADD CONSTRAINT "subject_audits_owner_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("owner_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subject_audits_latest_idx" ON "subject_audits" USING btree ("owner_id","kind","track_id","topic_id","lesson_id","term_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);