CREATE TABLE "board_retired_ids" (
	"user_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"item_id" varchar(40) NOT NULL,
	CONSTRAINT "board_retired_ids_user_id_board_id_item_id_pk" PRIMARY KEY("user_id","board_id","item_id")
);
--> statement-breakpoint
ALTER TABLE "board_changes" ADD COLUMN "actor" text;--> statement-breakpoint
ALTER TABLE "board_changes" ADD COLUMN "inverse" jsonb;--> statement-breakpoint
ALTER TABLE "board_changes" ADD COLUMN "undo_of" integer;--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "focus_revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "board_retired_ids" ADD CONSTRAINT "board_retired_ids_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_retired_ids" ADD CONSTRAINT "board_retired_ids_user_id_board_id_boards_user_id_id_fk" FOREIGN KEY ("user_id","board_id") REFERENCES "public"."boards"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_changes" ADD CONSTRAINT "board_changes_undo_target" FOREIGN KEY ("user_id","board_id","undo_of") REFERENCES "public"."board_changes"("user_id","board_id","revision") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "board_changes_undo" ON "board_changes" USING btree ("user_id","board_id","undo_of") WHERE "board_changes"."undo_of" is not null;--> statement-breakpoint
ALTER TABLE "board_changes" ADD CONSTRAINT "board_changes_undo_order" CHECK ("board_changes"."undo_of" between 1 and "board_changes"."base_revision");--> statement-breakpoint
ALTER TABLE "board_changes" ADD CONSTRAINT "board_changes_actor" CHECK ("board_changes"."actor" = 'session');--> statement-breakpoint
ALTER TABLE "board_changes" ADD CONSTRAINT "board_changes_inverse" CHECK (octet_length("board_changes"."inverse"::text) <= 4096);--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_focus_revision" CHECK ("boards"."focus_revision" between 0 and "boards"."revision");