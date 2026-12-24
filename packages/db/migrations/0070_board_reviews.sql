CREATE TABLE "board_reviews" (
	"user_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"item_id" varchar(40) NOT NULL,
	"ordinal" bigint GENERATED ALWAYS AS IDENTITY (sequence name "board_reviews_ordinal_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"revision" integer NOT NULL,
	"agent" text NOT NULL,
	"request_hash" text NOT NULL,
	"policy" varchar(64) NOT NULL,
	"identity" text NOT NULL,
	"subject" jsonb NOT NULL,
	"assessment" text NOT NULL,
	"reason" varchar(400) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_reviews_user_id_board_id_request_id_item_id_pk" PRIMARY KEY("user_id","board_id","request_id","item_id"),
	CONSTRAINT "board_reviews_revision" CHECK ("board_reviews"."revision" > 0),
	CONSTRAINT "board_reviews_hashes" CHECK ("board_reviews"."agent" ~ '^[0-9a-f]{64}$' and "board_reviews"."request_hash" ~ '^[0-9a-f]{64}$' and "board_reviews"."identity" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "board_reviews_subject" CHECK (("board_reviews"."subject"->>'id' = "board_reviews"."item_id" and "board_reviews"."subject"->>'type' in ('node', 'edge', 'focusStep')) is true and octet_length("board_reviews"."subject"::text) <= 65536),
	CONSTRAINT "board_reviews_finding" CHECK ("board_reviews"."assessment" in ('acceptable', 'revise', 'uncertain') and length(trim("board_reviews"."reason")) > 0 and length(trim("board_reviews"."policy")) > 0)
);
--> statement-breakpoint
ALTER TABLE "board_reviews" ADD CONSTRAINT "board_reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_reviews" ADD CONSTRAINT "board_reviews_user_id_board_id_boards_user_id_id_fk" FOREIGN KEY ("user_id","board_id") REFERENCES "public"."boards"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_reviews_latest" ON "board_reviews" USING btree ("user_id","board_id","item_id","ordinal" DESC NULLS LAST);
--> statement-breakpoint
-- Retain every finding, including superseded and stale evidence, until
-- deletion of the owning Board (including a cascade from its Owner).
CREATE FUNCTION guard_board_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' OR EXISTS (
    SELECT 1 FROM boards WHERE user_id = OLD.user_id AND id = OLD.board_id
  ) THEN
    RAISE check_violation USING MESSAGE = 'Immutable Board review';
  END IF;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER board_reviews_immutable
BEFORE UPDATE OR DELETE ON board_reviews
FOR EACH ROW EXECUTE FUNCTION guard_board_review();
