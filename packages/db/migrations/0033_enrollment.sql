CREATE TABLE "enrollments" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"left_at" timestamp with time zone,
	CONSTRAINT "enrollments_user_id_track_id_unique" UNIQUE("user_id","track_id")
);
--> statement-breakpoint
ALTER TABLE "exercise_attempts" DROP CONSTRAINT "exercise_attempts_user_id_track_id_tracks_user_id_id_fk";
--> statement-breakpoint
ALTER TABLE "exercise_attempts" DROP CONSTRAINT "exercise_attempts_user_id_lesson_id_lessons_user_id_id_fk";
--> statement-breakpoint
ALTER TABLE "grill_sessions" DROP CONSTRAINT "grill_sessions_user_id_track_id_tracks_user_id_id_fk";
--> statement-breakpoint
ALTER TABLE "lesson_flags" DROP CONSTRAINT "lesson_flags_source_track_id_tracks_id_fk";
--> statement-breakpoint
ALTER TABLE "lesson_flags" DROP CONSTRAINT "lesson_flags_source_lesson_id_lessons_id_fk";
--> statement-breakpoint
ALTER TABLE "lesson_progress" DROP CONSTRAINT "lesson_progress_user_id_lesson_id_lessons_user_id_id_fk";
--> statement-breakpoint
ALTER TABLE "quiz_attempts" DROP CONSTRAINT "quiz_attempts_user_id_lesson_id_lessons_user_id_id_fk";
--> statement-breakpoint
ALTER TABLE "tracks" DROP CONSTRAINT "tracks_forked_from_track_id_tracks_id_fk";
--> statement-breakpoint
DROP INDEX "lesson_flags_source_status";--> statement-breakpoint
DROP INDEX "tracks_fork_source_idx";--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD COLUMN "track_owner_id" uuid;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD COLUMN "lesson_owner_id" uuid;--> statement-breakpoint
ALTER TABLE "grill_sessions" ADD COLUMN "track_owner_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD COLUMN "lesson_owner_id" uuid;--> statement-breakpoint
ALTER TABLE "quiz_attempts" ADD COLUMN "lesson_owner_id" uuid;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_track_id_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."tracks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enrollments_track_idx" ON "enrollments" USING btree ("track_id");--> statement-breakpoint
-- Materialize eligibility before removing any attribution. Descendants of a Fork
-- and copies whose source disappeared retain their own content.
CREATE TEMP TABLE converted_tracks ON COMMIT DROP AS
SELECT f.id, f.user_id, f.created_at, s.id AS source_id, s.user_id AS source_owner
FROM tracks f JOIN tracks s ON s.id = f.forked_from_track_id
WHERE s.forked_from_track_id IS NULL AND s.forked_from_login IS NULL AND s.forked_from_slug IS NULL;
--> statement-breakpoint
INSERT INTO enrollments (user_id, track_id, created_at, updated_at)
SELECT user_id, source_id, min(created_at), min(created_at) FROM converted_tracks GROUP BY user_id, source_id;
--> statement-breakpoint
CREATE TEMP TABLE converted_lessons ON COMMIT DROP AS
SELECT m.*, f.source_owner, f.source_id FROM converted_tracks f JOIN fork_lesson_sources m
  ON m.track_id = f.id AND m.user_id = f.user_id JOIN lessons l
  ON l.id = m.source_lesson_id AND l.user_id = f.source_owner;
--> statement-breakpoint

-- Reads can converge when two Tracks contain the same author's Lesson.
INSERT INTO lesson_progress (user_id, lesson_owner_id, lesson_id, read_at, created_at, updated_at)
SELECT p.user_id, m.source_owner, m.source_lesson_id, min(p.read_at), min(p.created_at), max(p.updated_at)
FROM lesson_progress p JOIN converted_lessons m ON m.lesson_id = p.lesson_id AND m.user_id = p.user_id
GROUP BY p.user_id, m.source_owner, m.source_lesson_id
ON CONFLICT (user_id, lesson_id) DO UPDATE SET read_at = least(lesson_progress.read_at, excluded.read_at);
--> statement-breakpoint
DELETE FROM lesson_progress p USING converted_lessons m WHERE p.lesson_id=m.lesson_id AND p.user_id=m.user_id;
--> statement-breakpoint
UPDATE quiz_attempts a SET lesson_id=m.source_lesson_id, lesson_owner_id=m.source_owner
FROM converted_lessons m WHERE a.lesson_id=m.lesson_id AND a.user_id=m.user_id;
--> statement-breakpoint
UPDATE exercise_attempts a SET lesson_id=m.source_lesson_id, lesson_owner_id=m.source_owner
FROM converted_lessons m WHERE a.lesson_id=m.lesson_id AND a.user_id=m.user_id;
--> statement-breakpoint
UPDATE exercise_attempts a SET track_id=f.source_id, track_owner_id=f.source_owner
FROM converted_tracks f WHERE a.track_id=f.id AND a.user_id=f.user_id;
--> statement-breakpoint
UPDATE grill_sessions g SET track_id=f.source_id, track_owner_id=f.source_owner
FROM converted_tracks f WHERE g.track_id=f.id AND g.user_id=f.user_id;
--> statement-breakpoint
UPDATE exercise_attempts SET lesson_owner_id=user_id WHERE lesson_owner_id IS NULL;
--> statement-breakpoint
ALTER TABLE exercise_attempts ALTER COLUMN lesson_owner_id SET NOT NULL;
--> statement-breakpoint
UPDATE lesson_progress SET lesson_owner_id=user_id WHERE lesson_owner_id IS NULL;
--> statement-breakpoint
ALTER TABLE lesson_progress ALTER COLUMN lesson_owner_id SET NOT NULL;
--> statement-breakpoint
UPDATE quiz_attempts SET lesson_owner_id=user_id WHERE lesson_owner_id IS NULL;
--> statement-breakpoint
ALTER TABLE quiz_attempts ALTER COLUMN lesson_owner_id SET NOT NULL;
--> statement-breakpoint
UPDATE exercise_attempts SET track_owner_id=user_id WHERE track_id IS NOT NULL AND track_owner_id IS NULL;
--> statement-breakpoint
UPDATE grill_sessions SET track_owner_id=user_id WHERE track_id IS NOT NULL AND track_owner_id IS NULL;
--> statement-breakpoint

-- Include existing direct Flags in the deduplication before reinstating uniqueness.
DROP INDEX lesson_flags_open_target;
--> statement-breakpoint
DELETE FROM lesson_flags flag USING converted_tracks f
WHERE flag.track_id=f.id AND NOT EXISTS (
  SELECT 1 FROM converted_lessons m JOIN lessons s ON s.id=m.source_lesson_id
  WHERE m.track_id=f.id AND m.lesson_id=flag.lesson_id AND m.source_lesson_id=flag.source_lesson_id
    AND (flag.block_id IS NULL OR (flag.block_id=ANY(m.block_ids)
      AND s.blocks @> jsonb_build_array(jsonb_build_object('id',flag.block_id)))));
--> statement-breakpoint
UPDATE lesson_flags flag SET track_owner_id=m.source_owner, track_id=m.source_id, lesson_id=m.source_lesson_id
FROM converted_lessons m WHERE flag.track_id=m.track_id AND flag.lesson_id=m.lesson_id;
--> statement-breakpoint
DELETE FROM lesson_flags WHERE id IN (
  SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY user_id, track_id, lesson_id, block_id, kind
    ORDER BY created_at DESC, id DESC) AS position FROM lesson_flags WHERE resolved_at IS NULL) ranked
  WHERE position > 1);
--> statement-breakpoint
CREATE UNIQUE INDEX lesson_flags_open_target ON lesson_flags (user_id,track_id,lesson_id,coalesce(block_id,''),kind) WHERE resolved_at IS NULL;
--> statement-breakpoint

DELETE FROM lessons l USING converted_lessons m WHERE l.id=m.lesson_id AND l.user_id=m.user_id;
--> statement-breakpoint
DELETE FROM tracks t USING converted_tracks f WHERE t.id=f.id;
--> statement-breakpoint
DROP TABLE fork_lesson_sources;
--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD CONSTRAINT "exercise_attempts_track_owner_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("track_owner_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD CONSTRAINT "exercise_attempts_lesson_owner_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("lesson_owner_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grill_sessions" ADD CONSTRAINT "grill_sessions_track_owner_id_track_id_tracks_user_id_id_fk" FOREIGN KEY ("track_owner_id","track_id") REFERENCES "public"."tracks"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_lesson_owner_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("lesson_owner_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_attempts" ADD CONSTRAINT "quiz_attempts_lesson_owner_id_lesson_id_lessons_user_id_id_fk" FOREIGN KEY ("lesson_owner_id","lesson_id") REFERENCES "public"."lessons"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_flags" DROP COLUMN "from_fork";--> statement-breakpoint
ALTER TABLE "lesson_flags" DROP COLUMN "source_track_id";--> statement-breakpoint
ALTER TABLE "lesson_flags" DROP COLUMN "source_lesson_id";--> statement-breakpoint
ALTER TABLE "tracks" DROP COLUMN "forked_from_track_id";--> statement-breakpoint
ALTER TABLE "tracks" DROP COLUMN "forked_from_login";--> statement-breakpoint
ALTER TABLE "tracks" DROP COLUMN "forked_from_slug";--> statement-breakpoint
ALTER TABLE "exercise_attempts" ADD CONSTRAINT "exercise_attempts_track_owner" CHECK (("exercise_attempts"."track_id" is null) = ("exercise_attempts"."track_owner_id" is null));--> statement-breakpoint
ALTER TABLE "grill_sessions" ADD CONSTRAINT "grill_sessions_track_owner" CHECK (("grill_sessions"."track_id" is null) = ("grill_sessions"."track_owner_id" is null));