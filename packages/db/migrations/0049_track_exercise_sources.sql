CREATE TABLE "track_exercise_sources" (
	"user_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"exercise_id" uuid PRIMARY KEY NOT NULL,
	"lesson_id" uuid NOT NULL,
	"block_id" text NOT NULL,
	CONSTRAINT "track_exercise_sources_origin" UNIQUE("lesson_id","block_id","track_id")
);
--> statement-breakpoint
ALTER TABLE "track_exercise_sources" ADD CONSTRAINT "track_exercise_sources_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_exercise_sources" ADD CONSTRAINT "track_exercise_sources_user_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("user_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_exercise_sources" ADD CONSTRAINT "track_exercise_sources_exercise_fk" FOREIGN KEY ("user_id","track_id","exercise_id") REFERENCES "public"."track_exercises"("user_id","track_id","id") ON DELETE cascade ON UPDATE no action;