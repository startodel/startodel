ALTER TABLE "topic_translations" ADD COLUMN "objectives" jsonb;--> statement-breakpoint
ALTER TABLE "topics" ADD COLUMN "objectives" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "track_translations" ADD COLUMN "audience" text;--> statement-breakpoint
ALTER TABLE "tracks" ADD COLUMN "audience" text;