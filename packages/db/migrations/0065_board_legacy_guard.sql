-- Previous writers omit actor. They still lock and update the Board before
-- inserting its receipt in the same transaction, so rejection rolls back both.
CREATE FUNCTION guard_legacy_board_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.ops) AS op(item)
    JOIN board_retired_ids AS retired
      ON retired.user_id = NEW.user_id AND retired.board_id = NEW.board_id
      AND retired.item_id = op.item->>'id'
  ) THEN
    RAISE check_violation USING MESSAGE = 'Retired Board ID';
  END IF;

  -- The previous writer checks the last surviving step, which can predate a removal.
  IF NEW.ops @> '[{"op":"addFocusStep"}]'::jsonb AND EXISTS (
    SELECT 1 FROM boards
    WHERE user_id = NEW.user_id AND id = NEW.board_id AND focus_revision > NEW.base_revision
  ) THEN
    RAISE check_violation USING MESSAGE = 'Stale Board focus steps';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER board_changes_guard_legacy
BEFORE INSERT ON board_changes
FOR EACH ROW WHEN (NEW.actor IS NULL)
EXECUTE FUNCTION guard_legacy_board_change();
