CREATE TABLE "lesson_rubrics" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"owner_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"content_hash" text NOT NULL,
	"rubric" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "lesson_rubrics_run_id_lesson_id_unique" UNIQUE("run_id","lesson_id"),
	CONSTRAINT "lesson_rubrics_revision" CHECK ("lesson_rubrics"."revision" >= 1),
	CONSTRAINT "lesson_rubrics_hash" CHECK ("lesson_rubrics"."content_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "lesson_rubrics_scores" CHECK (jsonb_typeof("lesson_rubrics"."rubric") = 'object'
      and "lesson_rubrics"."rubric" ?& array['accuracy','clarity','practice','pacing','style']
      and "lesson_rubrics"."rubric"->'accuracy' in ('1','2','3','4','5')
      and "lesson_rubrics"."rubric"->'clarity' in ('1','2','3','4','5')
      and "lesson_rubrics"."rubric"->'practice' in ('1','2','3','4','5')
      and "lesson_rubrics"."rubric"->'pacing' in ('1','2','3','4','5')
      and "lesson_rubrics"."rubric"->'style' in ('1','2','3','4','5'))
);
--> statement-breakpoint
ALTER TABLE "audit_runs" ADD COLUMN "snapshot_hash" text;--> statement-breakpoint
ALTER TABLE "audit_runs" ADD CONSTRAINT "audit_runs_owner_id_track_id_id_unique" UNIQUE("owner_id","track_id","id");
--> statement-breakpoint
ALTER TABLE "lesson_rubrics" ADD CONSTRAINT "lesson_rubrics_owner_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("owner_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_rubrics" ADD CONSTRAINT "lesson_rubrics_run_fk" FOREIGN KEY ("owner_id","track_id","run_id") REFERENCES "public"."audit_runs"("owner_id","track_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_rubrics_latest_idx" ON "lesson_rubrics" USING btree ("owner_id","track_id","lesson_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);