CREATE OR REPLACE FUNCTION quiz_question_results(questions jsonb, answers jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'hash', quiz_question_hash(q),
    'prompt', q->'prompt',
    'chosen', (q->'options')->choice,
    'correct', choice = (q->>'correctIndex')::int,
    'unknown', choice IS NULL
  ) || jsonb_strip_nulls(jsonb_build_object(
    'confidence', a->>'confidence'
  )) ORDER BY n), '[]'::jsonb)
  FROM jsonb_array_elements(answers) WITH ORDINALITY AS answer(a,n)
  CROSS JOIN LATERAL (SELECT questions->(n::int-1) AS q,
    CASE WHEN jsonb_typeof(a) = 'number' THEN a::int ELSE (a->>'choice')::int END AS choice
  ) version
$$;
--> statement-breakpoint
UPDATE quiz_attempts
SET question_results = (
  SELECT jsonb_agg(result - 'reasoning' ORDER BY position)
  FROM jsonb_array_elements(question_results) WITH ORDINALITY AS snapshot(result, position)
)
WHERE question_results @? '$[*].reasoning';
