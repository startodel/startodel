-- Give every Lesson Block a stable id. A well-formed id is kept, so a Quiz Attempt
-- that stored it still matches. A missing or invalid id becomes b plus 16 hex
-- characters of md5(lesson id || ':' || zero-based index), with -2, -3, … when
-- that id is already used in the Lesson.
DO $$
DECLARE
  lesson record;
  element jsonb;
  ordinal integer;
  assigned jsonb;
  candidate text;
  suffix integer;
  used text[];
  changed boolean;
BEGIN
  FOR lesson IN
    SELECT id, blocks FROM lessons WHERE jsonb_typeof(blocks) = 'array'
  LOOP
    used := ARRAY(
      SELECT item.value->>'id'
      FROM jsonb_array_elements(lesson.blocks) AS item(value)
      WHERE jsonb_typeof(item.value->'id') = 'string'
        AND item.value->>'id' ~ '^[A-Za-z0-9_-]{1,64}$'
    );
    assigned := '[]'::jsonb;
    ordinal := 0;
    changed := false;
    FOR element IN
      SELECT item.value
      FROM jsonb_array_elements(lesson.blocks) WITH ORDINALITY AS item(value, pos)
      ORDER BY item.pos
    LOOP
      IF jsonb_typeof(element->'id') = 'string'
         AND element->>'id' ~ '^[A-Za-z0-9_-]{1,64}$' THEN
        candidate := element->>'id';
      ELSE
        changed := true;
        candidate := 'b' || substr(md5(lesson.id::text || ':' || ordinal::text), 1, 16);
        suffix := 2;
        WHILE candidate = ANY (used) LOOP
          candidate := 'b' || substr(md5(lesson.id::text || ':' || ordinal::text), 1, 16)
            || '-' || suffix::text;
          suffix := suffix + 1;
        END LOOP;
        used := used || candidate;
        element := jsonb_set(element, '{id}', to_jsonb(candidate));
      END IF;
      assigned := assigned || jsonb_build_array(element);
      ordinal := ordinal + 1;
    END LOOP;
    IF changed THEN
      UPDATE lessons SET blocks = assigned WHERE id = lesson.id;
    END IF;
  END LOOP;
END $$;
