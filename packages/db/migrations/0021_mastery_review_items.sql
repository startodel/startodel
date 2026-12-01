-- Box 0 has a 24-hour interval. Enrollment is not a review result.
CREATE OR REPLACE FUNCTION enroll_mastered_topic() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO review_items (user_id, topic_id, box, due_at)
  VALUES (NEW.user_id, NEW.topic_id, 0, statement_timestamp() + interval '24 hours')
  ON CONFLICT (user_id, topic_id) DO NOTHING;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER topic_mastery_enroll_review
AFTER INSERT OR UPDATE OF level ON topic_mastery
FOR EACH ROW WHEN (NEW.level >= 2)
EXECUTE FUNCTION enroll_mastered_topic();
--> statement-breakpoint
INSERT INTO review_items (user_id, topic_id, box, due_at)
SELECT user_id, topic_id, 0, statement_timestamp() + interval '24 hours'
FROM topic_mastery WHERE level >= 2
ON CONFLICT (user_id, topic_id) DO NOTHING;
