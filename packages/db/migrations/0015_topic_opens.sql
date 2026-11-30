CREATE TABLE "topic_opens" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	CONSTRAINT "topic_opens_user_id_topic_id_unique" UNIQUE("user_id","topic_id")
);
--> statement-breakpoint
ALTER TABLE "topic_opens" ADD CONSTRAINT "topic_opens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_opens" ADD CONSTRAINT "topic_opens_user_id_topic_id_topics_user_id_id_fk" FOREIGN KEY ("user_id","topic_id") REFERENCES "public"."topics"("user_id","id") ON DELETE cascade ON UPDATE no action;