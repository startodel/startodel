CREATE TABLE "track_exercise_outcomes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"exercise_owner_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"outcome" text NOT NULL,
	CONSTRAINT "track_exercise_outcomes_user_id_exercise_id_unique" UNIQUE("user_id","exercise_id"),
	CONSTRAINT "track_exercise_outcome" CHECK ("track_exercise_outcomes"."outcome" in ('solved','solved-with-help'))
);
--> statement-breakpoint
ALTER TABLE "exercise_attempts" ALTER COLUMN "lesson_owner_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ALTER COLUMN "lesson_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ALTER COLUMN "block_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD COLUMN "exercise_id" uuid;--> statement-breakpoint
ALTER TABLE "track_exercise_outcomes" ADD CONSTRAINT "track_exercise_outcomes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_exercise_outcomes" ADD CONSTRAINT "track_exercise_outcomes_exercise_owner_id_exercise_id_track_exercises_user_id_id_fk" FOREIGN KEY ("exercise_owner_id","exercise_id") REFERENCES "public"."track_exercises"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD CONSTRAINT "exercise_attempts_track_exercise_fk" FOREIGN KEY ("track_owner_id","track_id","exercise_id") REFERENCES "public"."track_exercises"("user_id","track_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exercise_attempts_track_exercise" ON "exercise_attempts" USING btree ("user_id","exercise_id") WHERE "exercise_attempts"."exercise_id" is not null;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD CONSTRAINT "exercise_attempts_target" CHECK (("exercise_attempts"."exercise_id" is null and "exercise_attempts"."lesson_owner_id" is not null and "exercise_attempts"."lesson_id" is not null and "exercise_attempts"."block_id" is not null)
        or ("exercise_attempts"."exercise_id" is not null and "exercise_attempts"."track_id" is not null and "exercise_attempts"."lesson_owner_id" is null and "exercise_attempts"."lesson_id" is null and "exercise_attempts"."block_id" is null));