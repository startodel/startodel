CREATE TABLE "exercise_attempts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"track_id" uuid,
	"lesson_id" uuid NOT NULL,
	"block_id" text NOT NULL,
	"answer" text NOT NULL,
	"assessment" text,
	CONSTRAINT "exercise_attempts_answer_length" CHECK (length("exercise_attempts"."answer") between 1 and 10000),
	CONSTRAINT "exercise_attempts_assessment" CHECK ("exercise_attempts"."assessment" in ('got-it','partly','not-yet'))
);
--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD CONSTRAINT "exercise_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD CONSTRAINT "exercise_attempts_user_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("user_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD CONSTRAINT "exercise_attempts_user_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("user_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exercise_attempts_latest" ON "exercise_attempts" USING btree ("user_id","lesson_id","block_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);