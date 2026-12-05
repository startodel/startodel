ALTER TABLE "quiz_attempts" ADD COLUMN "context" text DEFAULT 'lesson' NOT NULL;--> statement-breakpoint
ALTER TABLE "quiz_attempts" ADD COLUMN "question_results" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "quiz_attempts_owner_lesson" ON "quiz_attempts" USING btree ("user_id","lesson_id");--> statement-breakpoint
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_context" CHECK ("quiz_attempts"."context" in ('lesson','practice'));
--> statement-breakpoint
CREATE FUNCTION quiz_question_hash(q jsonb) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT encode(sha256(convert_to(jsonb_build_array(
    q->'prompt', q->'code'->'language', q->'code'->'source', q->'options', q->'correctIndex'
  )::text, 'UTF8')), 'hex')
$$;
--> statement-breakpoint
CREATE FUNCTION quiz_question_results(questions jsonb, answers jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'hash', quiz_question_hash(q),
    'prompt', q->'prompt',
    'chosen', (q->'options')->(a::int),
    'correct', a = q->'correctIndex'
  ) ORDER BY n), '[]'::jsonb)
  FROM jsonb_array_elements(answers) WITH ORDINALITY AS answer(a,n)
  CROSS JOIN LATERAL (SELECT questions->(n::int-1) AS q) version
$$;
--> statement-breakpoint
UPDATE quiz_attempts a SET question_results = quiz_question_results(b->'questions', a.answers)
FROM lessons l CROSS JOIN LATERAL jsonb_array_elements(l.blocks) b
WHERE l.user_id = a.user_id AND l.id = a.lesson_id AND b->>'id' = a.block_id AND b->>'type' = 'quiz';
