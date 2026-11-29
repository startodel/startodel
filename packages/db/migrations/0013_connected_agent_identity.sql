ALTER TABLE "mcp_tokens" ADD COLUMN "client_name" varchar(128);--> statement-breakpoint
ALTER TABLE "mcp_tokens" ADD COLUMN "client_version" varchar(64);--> statement-breakpoint
ALTER TABLE "oauth_connections" ADD COLUMN "client_name" varchar(128);--> statement-breakpoint
ALTER TABLE "oauth_connections" ADD COLUMN "client_version" varchar(64);--> statement-breakpoint
ALTER TABLE "oauth_connections" ADD COLUMN "last_active_at" timestamp with time zone;