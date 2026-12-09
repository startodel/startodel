CREATE TABLE "page_visits" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"path" text NOT NULL,
	"referrer_host" text,
	"utm_source" varchar(128),
	"utm_medium" varchar(128),
	"utm_campaign" varchar(128),
	"device" text NOT NULL,
	"visitor_hash" text NOT NULL,
	CONSTRAINT "page_visits_device" CHECK ("page_visits"."device" in ('mobile', 'tablet', 'desktop'))
);
--> statement-breakpoint
CREATE TABLE "signup_sources" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"path" text NOT NULL,
	"referrer_host" text,
	"utm_source" varchar(128),
	"utm_medium" varchar(128),
	"utm_campaign" varchar(128)
);
--> statement-breakpoint
CREATE TABLE "traffic_state" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"salt_day" date NOT NULL,
	"salt" text NOT NULL,
	"collected_since" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "traffic_state_singleton" CHECK ("traffic_state"."singleton")
);
--> statement-breakpoint
ALTER TABLE "signup_sources" ADD CONSTRAINT "signup_sources_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_visits_created" ON "page_visits" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "page_visits_visitor_created" ON "page_visits" USING btree ("visitor_hash","created_at");