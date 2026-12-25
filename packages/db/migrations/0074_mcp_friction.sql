CREATE TABLE "mcp_friction" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"tool" varchar(64) NOT NULL,
	"section" varchar(64) DEFAULT '' NOT NULL,
	"category" text NOT NULL,
	"effect" text NOT NULL,
	"reports" integer NOT NULL,
	CONSTRAINT "mcp_friction_user_id_day_tool_section_category_effect_pk" PRIMARY KEY("user_id","day","tool","section","category","effect"),
	CONSTRAINT "mcp_friction_tool" CHECK ("mcp_friction"."tool" ~ '^[a-z][a-z0-9_]*$'),
	CONSTRAINT "mcp_friction_section" CHECK ("mcp_friction"."section" ~ '^[a-z0-9-]*$'),
	CONSTRAINT "mcp_friction_category" CHECK ("mcp_friction"."category" in ('guide_too_broad','unclear_guidance','literal_term_match','missing_projection','schema_mismatch','missing_capability')),
	CONSTRAINT "mcp_friction_effect" CHECK ("mcp_friction"."effect" in ('blocked','worked_around','retried_once','retried_2_to_3','retried_4_plus')),
	CONSTRAINT "mcp_friction_reports" CHECK ("mcp_friction"."reports" between 1 and 240)
);
--> statement-breakpoint
CREATE TABLE "mcp_friction_limits" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"hour_utc" timestamp NOT NULL,
	"used" integer NOT NULL,
	CONSTRAINT "mcp_friction_limits_used" CHECK ("mcp_friction_limits"."used" between 1 and 10)
);
--> statement-breakpoint
ALTER TABLE "mcp_friction" ADD CONSTRAINT "mcp_friction_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mcp_friction_limits" ADD CONSTRAINT "mcp_friction_limits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mcp_friction_day" ON "mcp_friction" USING btree ("day");--> statement-breakpoint
CREATE INDEX "mcp_friction_limits_hour" ON "mcp_friction_limits" USING btree ("hour_utc");