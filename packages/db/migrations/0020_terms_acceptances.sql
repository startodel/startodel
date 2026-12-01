CREATE TABLE "terms_acceptances" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"user_id" uuid NOT NULL,
	"document" text NOT NULL,
	"version" text NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now(),
	"source" text NOT NULL,
	CONSTRAINT "terms_acceptances_document" CHECK ("terms_acceptances"."document" in ('terms', 'privacy')),
	CONSTRAINT "terms_acceptances_source" CHECK ("terms_acceptances"."source" in ('onboarding', 'publish', 'backfill')),
	CONSTRAINT "terms_acceptances_time" CHECK ("terms_acceptances"."accepted_at" is not null or "terms_acceptances"."source" = 'backfill')
);
--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "published_terms_version" text;--> statement-breakpoint
ALTER TABLE "terms_acceptances" ADD CONSTRAINT "terms_acceptances_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "terms_acceptances_user_document_at" ON "terms_acceptances" USING btree ("user_id","document","accepted_at");
--> statement-breakpoint
INSERT INTO terms_acceptances (user_id, document, version, accepted_at, source)
SELECT id, 'terms', accepted_terms_version, accepted_terms_at, 'backfill'
FROM users WHERE accepted_terms_version IS NOT NULL;
--> statement-breakpoint
UPDATE tracks SET published_terms_version = users.accepted_terms_version
FROM users WHERE tracks.public AND tracks.user_id = users.id;
