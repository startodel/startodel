-- Keep question, option and Block positions. Translations key their Blocks by id.
CREATE FUNCTION pg_temp.upgrade_quiz_options(block jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT CASE WHEN block->>'type' = 'quiz' AND jsonb_typeof(block->'questions') = 'array'
    THEN jsonb_set(block, '{questions}', coalesce((
      SELECT jsonb_agg(CASE WHEN jsonb_typeof(q->'options') = 'array'
        THEN jsonb_set(q, '{options}', coalesce((
          SELECT jsonb_agg(jsonb_build_object('text', option) ORDER BY i)
          FROM jsonb_array_elements(q->'options') WITH ORDINALITY AS options(option, i)
        ), '[]')) ELSE q END ORDER BY n)
      FROM jsonb_array_elements(block->'questions') WITH ORDINALITY AS questions(q, n)
    ), '[]')) ELSE block END
$$;
--> statement-breakpoint
UPDATE lessons SET blocks = (
  SELECT jsonb_agg(pg_temp.upgrade_quiz_options(block) ORDER BY i)
  FROM jsonb_array_elements(blocks) WITH ORDINALITY AS originals(block, i)
) WHERE blocks @? '$[*] ? (@.type == "quiz")';
--> statement-breakpoint
UPDATE lesson_translations SET blocks = (
  SELECT jsonb_object_agg(id, pg_temp.upgrade_quiz_options(block))
  FROM jsonb_each(blocks) AS translated(id, block)
) WHERE blocks @? '$.* ? (@.type == "quiz")';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION quiz_question_hash(q jsonb) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(
    q->'prompt', q->'code'->'language', q->'code'->'source',
    jsonb_path_query_array(q, '$.options[*].text'), q->'correctIndex'
  )::text, 'UTF8')), 'hex')
$$;
--> statement-breakpoint
CREATE FUNCTION quiz_translation_hash(q jsonb) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT CASE WHEN q @? '$.options[*].feedback' THEN encode(sha256(convert_to((
    jsonb_build_array(quiz_question_hash(q)) || (
      SELECT jsonb_agg(option->'feedback' ORDER BY i)
      FROM jsonb_array_elements(q->'options') WITH ORDINALITY AS options(option, i)
    ))::text, 'UTF8')), 'hex') ELSE quiz_question_hash(q) END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION quiz_question_results(questions jsonb, answers jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'hash', quiz_question_hash(q),
    'prompt', q->'prompt',
    'chosen', (q->'options')->choice->'text',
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
