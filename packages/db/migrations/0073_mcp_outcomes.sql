CREATE TABLE "mcp_outcomes" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"tool" varchar(64) NOT NULL,
	"outcome" text NOT NULL,
	"calls" integer NOT NULL,
	"duration_ms" bigint NOT NULL,
	CONSTRAINT "mcp_outcomes_user_id_day_tool_outcome_pk" PRIMARY KEY("user_id","day","tool","outcome"),
	CONSTRAINT "mcp_outcomes_tool" CHECK ("mcp_outcomes"."tool" ~ '^[a-z][a-z0-9_]*$'),
	CONSTRAINT "mcp_outcomes_outcome" CHECK ("mcp_outcomes"."outcome" in ('success','invalid_input','invalid_output','not_found','tool_error')),
	CONSTRAINT "mcp_outcomes_totals" CHECK ("mcp_outcomes"."calls" between 1 and 1000000 and "mcp_outcomes"."duration_ms" between 0 and "mcp_outcomes"."calls"::bigint * 300000)
);
--> statement-breakpoint
ALTER TABLE "mcp_outcomes" ADD CONSTRAINT "mcp_outcomes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mcp_outcomes_day" ON "mcp_outcomes" USING btree ("day");