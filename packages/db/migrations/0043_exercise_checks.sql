CREATE TABLE "exercise_solution_views" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"lesson_owner_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"block_id" text NOT NULL,
	"step_id" text,
	"exercise_hash" text NOT NULL,
	CONSTRAINT "exercise_solution_views_step" UNIQUE NULLS NOT DISTINCT("user_id","lesson_id","block_id","step_id","exercise_hash")
);
--> statement-breakpoint
ALTER TABLE "exercise_attempts" DROP CONSTRAINT "exercise_attempts_answer_length";--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD COLUMN "step_id" text;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD COLUMN "run_results" jsonb;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD COLUMN "server_verified" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD COLUMN "solution_viewed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "exercise_solution_views" ADD CONSTRAINT "exercise_solution_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_solution_views" ADD CONSTRAINT "exercise_solution_views_lesson_owner_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("lesson_owner_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD CONSTRAINT "exercise_attempts_answer_length" CHECK ("exercise_attempts"."run_results" is not null or length("exercise_attempts"."answer") between 1 and 10000);