ALTER TABLE "board_changes" DROP CONSTRAINT "board_changes_agent";--> statement-breakpoint
ALTER TABLE "board_changes" ADD CONSTRAINT "board_changes_agent" CHECK (("board_changes"."actor" is not distinct from 'mcp') = ("board_changes"."agent" is not null)
        and ("board_changes"."agent" is null or (
          "board_changes"."undo_of" is null and
          case when "board_changes"."ops" @> '[{"op":"renameBoard"}]'::jsonb then
            num_nonnulls("board_changes"."inverse", "board_changes"."edit_inverse") = 0
            and "board_changes"."ops" = jsonb_build_array(jsonb_build_object('op', 'renameBoard', 'name', "board_changes"."ops"->0->>'name'))
            and (char_length(btrim("board_changes"."ops"->0->>'name')) between 1 and 100) is true
            and (jsonb_typeof("board_changes"."agent"->'binding') = 'string') is true
          else num_nonnulls("board_changes"."inverse", "board_changes"."edit_inverse") = 1 end
        )));