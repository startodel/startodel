CREATE TABLE "board_compact_noops" (
	"user_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"binding" text NOT NULL,
	"base_revision" integer NOT NULL,
	"target_aspect" text NOT NULL,
	"result" jsonb NOT NULL,
	CONSTRAINT "board_compact_noops_user_id_board_id_request_id_pk" PRIMARY KEY("user_id","board_id","request_id"),
	CONSTRAINT "board_compact_noops_result" CHECK ("board_compact_noops"."base_revision" >= 0 and "board_compact_noops"."target_aspect" in ('16:9','4:3','9:16') and "board_compact_noops"."result" @> '{"moved":0}'::jsonb and octet_length("board_compact_noops"."result"::text) <= 1024)
);
--> statement-breakpoint
ALTER TABLE "board_compact_noops" ADD CONSTRAINT "board_compact_noops_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_compact_noops" ADD CONSTRAINT "board_compact_noops_user_id_board_id_boards_user_id_id_fk" FOREIGN KEY ("user_id","board_id") REFERENCES "public"."boards"("user_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Older change writers also hold the Board lock, but know nothing about
-- no-op receipts. Protect the shared request namespace during rollout.
CREATE FUNCTION guard_board_compact_request() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM board_compact_noops
    WHERE user_id = NEW.user_id AND board_id = NEW.board_id AND request_id = NEW.request_id
  ) THEN
    RAISE unique_violation USING MESSAGE = 'Board request already used';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER board_changes_guard_compact_request
BEFORE INSERT ON board_changes
FOR EACH ROW EXECUTE FUNCTION guard_board_compact_request();
