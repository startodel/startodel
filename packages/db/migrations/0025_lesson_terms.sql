ALTER TABLE "lesson_translations" ADD COLUMN "terms" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "terms" jsonb DEFAULT '[]'::jsonb NOT NULL;