CREATE TABLE "practice_queue" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"lesson_owner_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"block_id" text NOT NULL,
	"step_id" text,
	"exercise_hash" text NOT NULL,
	"box" smallint NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	CONSTRAINT "practice_queue_step" UNIQUE NULLS NOT DISTINCT("user_id","lesson_id","block_id","step_id"),
	CONSTRAINT "practice_queue_box" CHECK ("practice_queue"."box" between 0 and 4)
);
--> statement-breakpoint
ALTER TABLE "practice_queue" ADD CONSTRAINT "practice_queue_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_queue" ADD CONSTRAINT "practice_queue_lesson_owner_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("lesson_owner_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "practice_queue_due" ON "practice_queue" USING btree ("user_id","due_at");