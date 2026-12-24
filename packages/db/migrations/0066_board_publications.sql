CREATE TABLE "board_publications" (
	"version_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"review" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"published_terms_version" text NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "board_publications_user_id_board_id_review_unique" UNIQUE("user_id","board_id","review"),
	CONSTRAINT "board_publications_revision" CHECK ("board_publications"."revision" > 0),
	CONSTRAINT "board_publications_v1" CHECK ("board_publications"."snapshot" @> '{"v":1}'::jsonb)
);
--> statement-breakpoint
ALTER TABLE "board_publications" ADD CONSTRAINT "board_publications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_publications" ADD CONSTRAINT "board_publications_user_id_board_id_boards_user_id_id_fk" FOREIGN KEY ("user_id","board_id") REFERENCES "public"."boards"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_publications_active_revision" ON "board_publications" USING btree ("user_id","board_id","revision") WHERE "board_publications"."revoked_at" is null;
--> statement-breakpoint
-- Only a one-way revocation may change an issued version, including during rollout.
CREATE FUNCTION guard_board_publication() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
     OR (to_jsonb(NEW) - 'revoked_at') IS DISTINCT FROM (to_jsonb(OLD) - 'revoked_at') THEN
    RAISE check_violation USING MESSAGE = 'Immutable Board publication';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER board_publications_immutable
BEFORE UPDATE ON board_publications
FOR EACH ROW EXECUTE FUNCTION guard_board_publication();
