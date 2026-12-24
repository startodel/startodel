ALTER TABLE "board_changes" DROP CONSTRAINT "board_changes_actor";--> statement-breakpoint
ALTER TABLE "board_changes" ADD COLUMN "agent" jsonb;--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "creation_agent" text;--> statement-breakpoint
ALTER TABLE "board_changes" ADD CONSTRAINT "board_changes_agent" CHECK (("board_changes"."actor" is not distinct from 'mcp') = ("board_changes"."agent" is not null) and ("board_changes"."agent" is null or (num_nonnulls("board_changes"."inverse", "board_changes"."edit_inverse") = 1 and "board_changes"."undo_of" is null)));--> statement-breakpoint
ALTER TABLE "board_changes" ADD CONSTRAINT "board_changes_actor" CHECK ("board_changes"."actor" in ('session', 'mcp'));