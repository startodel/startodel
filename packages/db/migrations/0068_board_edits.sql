ALTER TABLE "board_changes" ADD COLUMN "edit_inverse" jsonb;--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "edit_revisions" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "board_changes" ADD CONSTRAINT "board_changes_edit_inverse" CHECK ("board_changes"."edit_inverse" is null or ("board_changes"."inverse" is null and octet_length("board_changes"."edit_inverse"::text) <= 163840));--> statement-breakpoint
-- The first undo writer checks creation and position, but cannot see a later
-- content edit. Its proposed document must still contain every edited item.
-- This also catches an unsafe undo on rollback, before the receipt commits.
CREATE FUNCTION guard_board_edit_undo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM boards AS b
    CROSS JOIN LATERAL jsonb_object_keys(b.edit_revisions) AS edited(id)
    WHERE b.user_id = NEW.user_id AND b.id = NEW.board_id
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(
          (b.document->'nodes') || (b.document->'edges') || (b.document->'focusSteps')
        ) AS element(item) WHERE element.item->>'id' = edited.id
      )
  ) THEN
    RAISE check_violation USING MESSAGE = 'Cannot undo an edited Board item';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER board_changes_guard_edit_undo
BEFORE INSERT ON board_changes
FOR EACH ROW WHEN (NEW.undo_of IS NOT NULL)
EXECUTE FUNCTION guard_board_edit_undo();
