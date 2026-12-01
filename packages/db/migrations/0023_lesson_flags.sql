CREATE TABLE "fork_lesson_sources" (
	"user_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"source_lesson_id" uuid NOT NULL,
	"block_ids" text[] NOT NULL,
	CONSTRAINT "fork_lesson_sources_track_id_lesson_id_pk" PRIMARY KEY("track_id","lesson_id")
);
--> statement-breakpoint
CREATE TABLE "lesson_flags" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"track_owner_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"block_id" text,
	"kind" text NOT NULL,
	"comment" varchar(500) DEFAULT '' NOT NULL,
	"from_fork" boolean NOT NULL,
	"source_track_id" uuid,
	"source_lesson_id" uuid,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	CONSTRAINT "lesson_flags_kind_check" CHECK ("lesson_flags"."kind" in ('unclear','error','too-hard','outdated'))
);
--> statement-breakpoint
ALTER TABLE "fork_lesson_sources" ADD CONSTRAINT "fork_lesson_sources_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fork_lesson_sources" ADD CONSTRAINT "fork_lesson_sources_source_lesson_id_lessons_id_fk" FOREIGN KEY ("source_lesson_id") REFERENCES "public"."lessons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fork_lesson_sources" ADD CONSTRAINT "fork_lesson_sources_user_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("user_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fork_lesson_sources" ADD CONSTRAINT "fork_lesson_sources_user_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("user_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_flags" ADD CONSTRAINT "lesson_flags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_flags" ADD CONSTRAINT "lesson_flags_source_track_id_tracks_id_fk" FOREIGN KEY ("source_track_id") REFERENCES "public"."tracks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_flags" ADD CONSTRAINT "lesson_flags_source_lesson_id_lessons_id_fk" FOREIGN KEY ("source_lesson_id") REFERENCES "public"."lessons"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_flags" ADD CONSTRAINT "lesson_flags_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_flags" ADD CONSTRAINT "lesson_flags_track_owner_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("track_owner_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_flags" ADD CONSTRAINT "lesson_flags_track_owner_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("track_owner_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_flags_open_target" ON "lesson_flags" USING btree ("user_id","lesson_id",coalesce("block_id", ''),"kind") WHERE "lesson_flags"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "lesson_flags_track_status" ON "lesson_flags" USING btree ("track_id","resolved_at");--> statement-breakpoint
CREATE INDEX "lesson_flags_source_status" ON "lesson_flags" USING btree ("source_track_id","resolved_at");