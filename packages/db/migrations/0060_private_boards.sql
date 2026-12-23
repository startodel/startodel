CREATE TABLE "board_changes" (
	"user_id" uuid NOT NULL,
	"board_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"request_id" uuid NOT NULL,
	"base_revision" integer NOT NULL,
	"ops" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_changes_user_id_board_id_revision_pk" PRIMARY KEY("user_id","board_id","revision"),
	CONSTRAINT "board_changes_user_id_board_id_request_id_unique" UNIQUE("user_id","board_id","request_id"),
	CONSTRAINT "board_changes_base" CHECK ("board_changes"."base_revision" >= 0 and "board_changes"."base_revision" < "board_changes"."revision")
);
--> statement-breakpoint
CREATE TABLE "boards" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"request_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"document" jsonb NOT NULL,
	CONSTRAINT "boards_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "boards_user_id_request_id_unique" UNIQUE("user_id","request_id"),
	CONSTRAINT "boards_revision" CHECK ("boards"."revision" >= 0),
	CONSTRAINT "boards_document_v1" CHECK ("boards"."document" @> '{"v":1}'::jsonb)
);
--> statement-breakpoint
ALTER TABLE "board_changes" ADD CONSTRAINT "board_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_changes" ADD CONSTRAINT "board_changes_user_id_board_id_boards_user_id_id_fk" FOREIGN KEY ("user_id","board_id") REFERENCES "public"."boards"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;