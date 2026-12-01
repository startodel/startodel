CREATE TABLE "provider_identities" (
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"subject" text NOT NULL,
	"label" text NOT NULL,
	CONSTRAINT "provider_identities_provider_subject_pk" PRIMARY KEY("provider","subject"),
	CONSTRAINT "provider_identities_user_id_provider_unique" UNIQUE("user_id","provider")
);
--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_github_id_unique";--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_sign_in_method";--> statement-breakpoint
ALTER TABLE "provider_identities" ADD CONSTRAINT "provider_identities_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
INSERT INTO "provider_identities" ("user_id", "provider", "subject", "label")
SELECT "id", 'github', "github_id"::text, "login" FROM "users" WHERE "github_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "github_id";