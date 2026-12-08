CREATE TABLE "invite_codes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"track_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"label" text NOT NULL,
	"code_hash" text NOT NULL,
	"code_tail" varchar(4) NOT NULL,
	"redeemed_by" uuid,
	"enrollment_id" uuid,
	"redeemed_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invite_codes_code_hash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
ALTER TABLE "tracks" DROP CONSTRAINT "tracks_pin_check";--> statement-breakpoint
DROP INDEX "tracks_public_slug_unique";--> statement-breakpoint
ALTER TABLE "enrollments" ADD COLUMN "revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "visibility" text DEFAULT 'private' NOT NULL;--> statement-breakpoint
UPDATE "tracks" SET "visibility" = 'public' WHERE "public";--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_user_id_track_id_id_unique" UNIQUE("user_id","track_id","id");--> statement-breakpoint
ALTER TABLE "invite_codes" ADD CONSTRAINT "invite_codes_owner_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("owner_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invite_codes" ADD CONSTRAINT "invite_codes_redemption_fk" FOREIGN KEY ("redeemed_by","track_id","enrollment_id") REFERENCES "public"."enrollments"("user_id","track_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invite_codes_track_idx" ON "invite_codes" USING btree ("owner_id","track_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tracks_shared_slug_unique" ON "tracks" USING btree ("slug") WHERE "tracks"."visibility" <> 'private';--> statement-breakpoint
ALTER TABLE "tracks" DROP COLUMN "public";--> statement-breakpoint
ALTER TABLE "tracks" ADD CONSTRAINT "tracks_visibility_check" CHECK ("tracks"."visibility" in ('private','invite','public'));--> statement-breakpoint
ALTER TABLE "tracks" ADD CONSTRAINT "tracks_pin_check" CHECK ("tracks"."pin_order" is null or ("tracks"."visibility" = 'public' and "tracks"."pin_order" between 1 and 6));