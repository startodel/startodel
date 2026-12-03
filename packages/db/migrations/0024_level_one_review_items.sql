INSERT INTO review_items (user_id, topic_id, box, due_at)
SELECT m.user_id, m.topic_id, 0, statement_timestamp()
FROM topic_mastery m
WHERE m.level = 1
  AND EXISTS (
    SELECT 1 FROM lessons l
    WHERE l.user_id = m.user_id AND l.topic_id = m.topic_id
      AND l.blocks @? '$[*] ? (@.type == "quiz").questions[0]'
  )
  AND NOT EXISTS (
    SELECT 1 FROM lessons l
    LEFT JOIN lesson_progress p ON p.user_id = l.user_id AND p.lesson_id = l.id
    WHERE l.user_id = m.user_id AND l.topic_id = m.topic_id AND p.read_at IS NULL
  )
ORDER BY m.user_id, m.topic_id
ON CONFLICT (user_id, topic_id) DO NOTHING;
