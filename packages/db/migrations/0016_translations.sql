CREATE TABLE "lesson_translations" (
	"user_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"language" text NOT NULL,
	"title" text,
	"summary" text,
	"blocks" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"source_revision" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_translations_lesson_id_language_pk" PRIMARY KEY("lesson_id","language"),
	CONSTRAINT "lesson_translations_language_check" CHECK ("lesson_translations"."language" in ('ru','en')),
	CONSTRAINT "lesson_translations_source_revision_check" CHECK ("lesson_translations"."source_revision" >= 1)
);
--> statement-breakpoint
CREATE TABLE "topic_translations" (
	"user_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"language" text NOT NULL,
	"title" text,
	"summary" text,
	"source_revision" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "topic_translations_topic_id_language_pk" PRIMARY KEY("topic_id","language"),
	CONSTRAINT "topic_translations_language_check" CHECK ("topic_translations"."language" in ('ru','en')),
	CONSTRAINT "topic_translations_source_revision_check" CHECK ("topic_translations"."source_revision" >= 1)
);
--> statement-breakpoint
CREATE TABLE "track_translations" (
	"user_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"language" text NOT NULL,
	"title" text,
	"description" text,
	"source_revision" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "track_translations_track_id_language_pk" PRIMARY KEY("track_id","language"),
	CONSTRAINT "track_translations_language_check" CHECK ("track_translations"."language" in ('ru','en')),
	CONSTRAINT "track_translations_source_revision_check" CHECK ("track_translations"."source_revision" >= 1)
);
--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "language" text;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "language" text;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "available_languages" text[];--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "reading_language" text;--> statement-breakpoint
UPDATE "tracks" SET "available_languages" = ARRAY["language"], "revision" = 1;--> statement-breakpoint
UPDATE "topics" AS t SET "language" = picked.language
FROM (
  SELECT DISTINCT ON (tt.topic_id) tt.topic_id, tr.language
  FROM "track_topics" AS tt
  INNER JOIN "tracks" AS tr ON tr.user_id = tt.user_id AND tr.id = tt.track_id
  ORDER BY tt.topic_id, tr.created_at, tr.id
) AS picked
WHERE t.id = picked.topic_id AND t.language IS NULL;--> statement-breakpoint
-- Unicode Cyrillic letters, the same set as migration 0008.
UPDATE "topics" SET "language" = CASE
  WHEN "title" COLLATE "C" ~ U&'[\0400-\0481\048a-\052f\1c80-\1c8a\1d2b\1d78\a640-\a66e\a67f-\a69d\+01e030-\+01e06d]' THEN 'ru'
  ELSE 'en'
END
WHERE "language" IS NULL;--> statement-breakpoint
UPDATE "topics" SET "revision" = 1 WHERE "revision" IS NULL;--> statement-breakpoint
UPDATE "lessons" AS l SET "language" = t.language
FROM "topics" AS t
WHERE t.user_id = l.user_id AND t.id = l.topic_id AND l.language IS NULL;--> statement-breakpoint
UPDATE "lessons" SET "revision" = 1 WHERE "revision" IS NULL;--> statement-breakpoint
ALTER TABLE "lessons" ALTER COLUMN "language" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "topics" ALTER COLUMN "language" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "tracks" ALTER COLUMN "available_languages" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_translations" ADD CONSTRAINT "lesson_translations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_translations" ADD CONSTRAINT "lesson_translations_user_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("user_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_translations" ADD CONSTRAINT "topic_translations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topic_translations" ADD CONSTRAINT "topic_translations_user_id_topic_id_topics_user_id_id_fk" FOREIGN KEY ("user_id","topic_id") REFERENCES "public"."topics"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_translations" ADD CONSTRAINT "track_translations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "track_translations" ADD CONSTRAINT "track_translations_user_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("user_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_revision_check" CHECK ("lessons"."revision" >= 1);--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_revision_check" CHECK ("topics"."revision" >= 1);--> statement-breakpoint
ALTER TABLE "tracks" ADD CONSTRAINT "tracks_revision_check" CHECK ("tracks"."revision" >= 1);--> statement-breakpoint
ALTER TABLE "tracks" ADD CONSTRAINT "tracks_available_languages_check" CHECK ("tracks"."language" = any("tracks"."available_languages") and "tracks"."available_languages" <@ array["tracks"."language", 'ru', 'en']::text[]);--> statement-breakpoint
ALTER TABLE "tracks" ADD CONSTRAINT "tracks_reading_language_check" CHECK ("tracks"."reading_language" is null or "tracks"."reading_language" = any("tracks"."available_languages"));
