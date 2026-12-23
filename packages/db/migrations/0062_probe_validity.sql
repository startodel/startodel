CREATE TABLE "probe_challenges" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"version_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"challenge" jsonb NOT NULL,
	"disputed" boolean NOT NULL,
	"case_id" uuid,
	"packet_hash" text,
	"commitment" text NOT NULL,
	CONSTRAINT "probe_challenge_order" UNIQUE("user_id","track_id","version_id","ordinal"),
	CONSTRAINT "probe_challenge_packet" CHECK (("probe_challenges"."case_id" is null) = ("probe_challenges"."packet_hash" is null))
);
--> statement-breakpoint
CREATE TABLE "probe_retries" (
	"user_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"retry_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"result" jsonb NOT NULL,
	CONSTRAINT "probe_retries_user_id_track_id_retry_key_pk" PRIMARY KEY("user_id","track_id","retry_key")
);
--> statement-breakpoint
CREATE TABLE "probe_versions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"predecessor_id" uuid,
	"proposal" jsonb NOT NULL,
	"exposure" jsonb NOT NULL,
	"commitment" text NOT NULL,
	CONSTRAINT "probe_versions_user_id_track_id_id_unique" UNIQUE("user_id","track_id","id")
);
--> statement-breakpoint
ALTER TABLE "probe_challenges" ADD CONSTRAINT "probe_challenges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "probe_challenges" ADD CONSTRAINT "probe_challenge_version" FOREIGN KEY ("user_id","track_id","version_id") REFERENCES "public"."probe_versions"("user_id","track_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "probe_retries" ADD CONSTRAINT "probe_retries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "probe_retries" ADD CONSTRAINT "probe_retries_user_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("user_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "probe_versions" ADD CONSTRAINT "probe_versions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "probe_versions" ADD CONSTRAINT "probe_versions_user_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("user_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "probe_versions" ADD CONSTRAINT "probe_previous_version" FOREIGN KEY ("user_id","track_id","predecessor_id") REFERENCES "public"."probe_versions"("user_id","track_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "probe_successor" ON "probe_versions" USING btree ("user_id","track_id","predecessor_id");