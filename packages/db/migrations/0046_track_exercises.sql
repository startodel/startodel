CREATE TABLE "track_exercise_lessons" (
	"user_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "track_exercise_lessons_exercise_id_kind_lesson_id_pk" PRIMARY KEY("exercise_id","kind","lesson_id"),
	CONSTRAINT "track_exercise_lessons_exercise_id_kind_position_unique" UNIQUE("exercise_id","kind","position"),
	CONSTRAINT "track_exercise_lessons_kind" CHECK ("track_exercise_lessons"."kind" in ('unlockedBy','relatedLessons')),
	CONSTRAINT "track_exercise_lessons_position" CHECK ("track_exercise_lessons"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "track_exercise_translations" (
	"user_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"language" text NOT NULL,
	"source_hash" text NOT NULL,
	"exercise" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "track_exercise_translations_exercise_id_language_pk" PRIMARY KEY("exercise_id","language"),
	CONSTRAINT "track_exercise_translations_language" CHECK ("track_exercise_translations"."language" in ('ru','en')),
	CONSTRAINT "track_exercise_translations_hash" CHECK ("track_exercise_translations"."source_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "track_exercises" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"body" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "track_exercises_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "track_exercises_user_id_track_id_id_unique" UNIQUE("user_id","track_id","id"),
	CONSTRAINT "track_exercises_order" UNIQUE("track_id","position") DEFERRABLE INITIALLY DEFERRED,
	CONSTRAINT "track_exercises_position" CHECK ("track_exercises"."position" >= 0),
	CONSTRAINT "track_exercises_revision" CHECK ("track_exercises"."revision" >= 1)
);
--> statement-breakpoint
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_user_id_topic_id_id_unique" UNIQUE("user_id","topic_id","id");--> statement-breakpoint
ALTER TABLE "track_topics" ADD CONSTRAINT "track_topics_user_id_track_id_topic_id_unique" UNIQUE("user_id","track_id","topic_id");--> statement-breakpoint
ALTER TABLE "track_exercise_lessons" ADD CONSTRAINT "track_exercise_lessons_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_exercise_lessons" ADD CONSTRAINT "track_exercise_lessons_exercise_fk" FOREIGN KEY ("user_id","track_id","exercise_id") REFERENCES "public"."track_exercises"("user_id","track_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_exercise_lessons" ADD CONSTRAINT "track_exercise_lessons_membership_fk" FOREIGN KEY ("user_id","track_id","topic_id") REFERENCES "public"."track_topics"("user_id","track_id","topic_id") ON DELETE no action ON UPDATE no action DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "track_exercise_lessons" ADD CONSTRAINT "track_exercise_lessons_lesson_fk" FOREIGN KEY ("user_id","topic_id","lesson_id") REFERENCES "public"."lessons"("user_id","topic_id","id") ON DELETE no action ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "track_exercise_translations" ADD CONSTRAINT "track_exercise_translations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_exercise_translations" ADD CONSTRAINT "track_exercise_translations_user_id_exercise_id_track_exercises_user_id_id_fk" FOREIGN KEY ("user_id","exercise_id") REFERENCES "public"."track_exercises"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_exercises" ADD CONSTRAINT "track_exercises_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_exercises" ADD CONSTRAINT "track_exercises_user_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("user_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;
