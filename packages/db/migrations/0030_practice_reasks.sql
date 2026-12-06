ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_user_id_id_unique" UNIQUE("user_id","id");--> statement-breakpoint
CREATE TABLE "quiz_reasks" (
	"user_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"question_index" smallint NOT NULL,
	"position" smallint NOT NULL,
	"variant" smallint,
	"choice" smallint,
	"confidence" text,
	"correct" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quiz_reasks_user_id_attempt_id_question_index_pk" PRIMARY KEY("user_id","attempt_id","question_index"),
	CONSTRAINT "quiz_reasks_user_id_attempt_id_position_unique" UNIQUE("user_id","attempt_id","position"),
	CONSTRAINT "quiz_reasks_indices" CHECK ("quiz_reasks"."question_index" between 0 and 9 and "quiz_reasks"."position" between 0 and 9 and ("quiz_reasks"."variant" is null or "quiz_reasks"."variant" between 0 and 2)),
	CONSTRAINT "quiz_reasks_response" CHECK (("quiz_reasks"."choice" is null and "quiz_reasks"."confidence" is null and not "quiz_reasks"."correct") or ("quiz_reasks"."choice" is not null and "quiz_reasks"."choice" between 0 and 5 and ("quiz_reasks"."confidence" is null or "quiz_reasks"."confidence" in ('sure','unsure'))))
);
--> statement-breakpoint
ALTER TABLE "quiz_reasks" ADD CONSTRAINT "quiz_reasks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_reasks" ADD CONSTRAINT "quiz_reasks_user_id_attempt_id_quiz_attempts_user_id_id_fk" FOREIGN KEY ("user_id","attempt_id") REFERENCES "public"."quiz_attempts"("user_id","id") ON DELETE cascade ON UPDATE no action;
