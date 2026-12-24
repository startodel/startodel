ALTER TABLE "probe_challenges" ADD CONSTRAINT "probe_owned_challenge" UNIQUE("user_id","track_id","version_id","id");--> statement-breakpoint
CREATE TABLE "probe_retractions" (
	"user_id" uuid NOT NULL,
	"track_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"after_evidence" integer NOT NULL,
	"version_id" uuid NOT NULL,
	"challenge_id" uuid NOT NULL,
	"case_id" uuid,
	"first" integer,
	"correction" jsonb NOT NULL,
	"retry_key" text NOT NULL,
	"commitment" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "probe_retractions_user_id_track_id_ordinal_pk" PRIMARY KEY("user_id","track_id","ordinal"),
	CONSTRAINT "retraction_retry" UNIQUE("user_id","track_id","retry_key"),
	CONSTRAINT "retraction_order" CHECK (("probe_retractions"."first" is null) = ("probe_retractions"."case_id" is null)
      and ("probe_retractions"."first" is null) = ("probe_retractions"."correction"->'target'->>'kind' = 'challenge')
      and "probe_retractions"."first" <= "probe_retractions"."after_evidence")
);
--> statement-breakpoint
ALTER TABLE "probe_retractions" ADD CONSTRAINT "probe_retractions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "probe_retractions" ADD CONSTRAINT "retraction_challenge" FOREIGN KEY ("user_id","track_id","version_id","challenge_id") REFERENCES "public"."probe_challenges"("user_id","track_id","version_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "probe_retractions" ADD CONSTRAINT "retraction_response" FOREIGN KEY ("user_id","track_id","case_id","first") REFERENCES "public"."probe_evidence"("user_id","track_id","case_id","ordinal") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "retraction_target" ON "probe_retractions" USING btree ("user_id","track_id","challenge_id",("first" is null));
--> statement-breakpoint
-- Both writers take the same Track lock before appending. An older image
-- can still dispatch a withdrawn challenge during a rollout or rollback.
-- Reject its late response before it can invalidate a passing repair pair.
CREATE FUNCTION guard_probe_isolation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  prior jsonb;
BEGIN
  -- Only a separate editorial confirmation can justify repairing a
  -- withdrawn finding. It may also follow an already completed repair.
  IF NEW.entry->>'operation' = 'repair' AND EXISTS (
    SELECT 1 FROM "public"."probe_evidence"
    WHERE user_id = NEW.user_id AND track_id = NEW.track_id AND case_id = NEW.case_id
      AND parent = NEW.parent AND entry->>'operation' = 'confirm_gap'
  ) THEN
    -- Older writers mistake the latest child (including a confirmation)
    -- for the last repair. Match the current writer's same-reading rule.
    SELECT binding INTO prior FROM "public"."probe_evidence"
    WHERE user_id = NEW.user_id AND track_id = NEW.track_id AND case_id = NEW.case_id
      AND parent = NEW.parent AND entry->>'operation' = 'repair'
    ORDER BY ordinal DESC LIMIT 1;
    IF prior->'exposure' = NEW.binding->'exposure' AND NOT EXISTS (
      SELECT 1 FROM "public"."probe_retractions" r
      JOIN "public"."probe_evidence" f ON f.user_id = r.user_id AND f.track_id = r.track_id
        AND f.challenge_id = r.challenge_id AND f.parent IS NULL
      WHERE r.user_id = NEW.user_id AND r.track_id = NEW.track_id
        AND r.version_id IN (SELECT (p->>'versionId')::uuid FROM jsonb_array_elements(prior->'probes') p)
    ) THEN
      RAISE check_violation USING MESSAGE = 'Repair already registered for this reading';
    END IF;
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM "public"."probe_retractions"
    WHERE user_id = NEW.user_id AND track_id = NEW.track_id AND challenge_id = NEW.challenge_id
  ) THEN
    RAISE check_violation USING MESSAGE = 'Probe isolation withdrawn';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER probe_evidence_guard_isolation
BEFORE INSERT ON probe_evidence
FOR EACH ROW WHEN (
  NEW.parent IS NULL OR NEW.entry->'judgment'->>'kind' IN ('supported', 'teaching_gap')
  OR NEW.entry->>'operation' = 'repair'
)
EXECUTE FUNCTION guard_probe_isolation();
