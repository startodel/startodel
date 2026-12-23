ALTER TABLE "probe_challenges" ADD CONSTRAINT "probe_case" UNIQUE("user_id","track_id","version_id","id","case_id");--> statement-breakpoint
CREATE TABLE "probe_evidence" (
	"user_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"challenge_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"parent" integer,
	"retry_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"entry" jsonb NOT NULL,
	"binding" jsonb NOT NULL,
	"commitment" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "probe_evidence_user_id_track_id_ordinal_pk" PRIMARY KEY("user_id","track_id","ordinal"),
	CONSTRAINT "evidence_retry" UNIQUE("user_id","track_id","retry_key"),
	CONSTRAINT "evidence_history" UNIQUE("user_id","track_id","case_id","ordinal"),
	CONSTRAINT "evidence_order" CHECK (("probe_evidence"."parent" is null) = ("probe_evidence"."entry"->>'operation' = 'freeze') and "probe_evidence"."parent" < "probe_evidence"."ordinal")
);
--> statement-breakpoint
ALTER TABLE "probe_evidence" ADD CONSTRAINT "probe_evidence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "probe_evidence" ADD CONSTRAINT "evidence_case" FOREIGN KEY ("user_id","track_id","version_id","challenge_id","case_id") REFERENCES "public"."probe_challenges"("user_id","track_id","version_id","id","case_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "probe_evidence" ADD CONSTRAINT "evidence_parent" FOREIGN KEY ("user_id","track_id","case_id","parent") REFERENCES "public"."probe_evidence"("user_id","track_id","case_id","ordinal") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "evidence_first" ON "probe_evidence" USING btree ("user_id","track_id","case_id") WHERE "probe_evidence"."parent" is null;--> statement-breakpoint
CREATE INDEX "evidence_version" ON "probe_evidence" USING btree ("user_id","track_id","version_id","ordinal");--> statement-breakpoint
CREATE INDEX "evidence_children" ON "probe_evidence" USING btree ("user_id","track_id","parent","ordinal");
