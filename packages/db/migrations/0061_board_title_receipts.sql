ALTER TABLE "boards" ADD COLUMN "creation_name" varchar(100);--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "name_revision" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_name_revision" CHECK ("boards"."name_revision" between 0 and "boards"."revision");