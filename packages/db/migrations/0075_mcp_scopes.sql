ALTER TABLE "oauth_clients" ADD COLUMN "scope" text DEFAULT 'mcp' NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_connections" ADD COLUMN "scope" text DEFAULT 'mcp' NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_requests" ADD COLUMN "scope" text DEFAULT 'mcp' NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_clients" ADD CONSTRAINT "oauth_clients_scope" CHECK ("scope" in ('mcp', 'mcp:learner', 'mcp:author', 'mcp:learner mcp:author', 'mcp:boards', 'mcp:learner mcp:boards', 'mcp:author mcp:boards', 'mcp:learner mcp:author mcp:boards', 'mcp:platform', 'mcp:learner mcp:platform', 'mcp:author mcp:platform', 'mcp:learner mcp:author mcp:platform', 'mcp:boards mcp:platform', 'mcp:learner mcp:boards mcp:platform', 'mcp:author mcp:boards mcp:platform', 'mcp:learner mcp:author mcp:boards mcp:platform'));--> statement-breakpoint
ALTER TABLE "oauth_connections" ADD CONSTRAINT "oauth_connections_scope" CHECK ("scope" in ('mcp', 'mcp:learner', 'mcp:author', 'mcp:learner mcp:author', 'mcp:boards', 'mcp:learner mcp:boards', 'mcp:author mcp:boards', 'mcp:learner mcp:author mcp:boards', 'mcp:platform', 'mcp:learner mcp:platform', 'mcp:author mcp:platform', 'mcp:learner mcp:author mcp:platform', 'mcp:boards mcp:platform', 'mcp:learner mcp:boards mcp:platform', 'mcp:author mcp:boards mcp:platform', 'mcp:learner mcp:author mcp:boards mcp:platform'));--> statement-breakpoint
ALTER TABLE "oauth_requests" ADD CONSTRAINT "oauth_requests_scope" CHECK ("scope" in ('mcp', 'mcp:learner', 'mcp:author', 'mcp:learner mcp:author', 'mcp:boards', 'mcp:learner mcp:boards', 'mcp:author mcp:boards', 'mcp:learner mcp:author mcp:boards', 'mcp:platform', 'mcp:learner mcp:platform', 'mcp:author mcp:platform', 'mcp:learner mcp:author mcp:platform', 'mcp:boards mcp:platform', 'mcp:learner mcp:boards mcp:platform', 'mcp:author mcp:boards mcp:platform', 'mcp:learner mcp:author mcp:boards mcp:platform'));
--> statement-breakpoint
-- A different scope requires a new registration, request or grant. Refresh
-- tokens inherit the grant through their existing composite foreign key.
CREATE FUNCTION guard_oauth_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.scope IS DISTINCT FROM OLD.scope THEN
    RAISE check_violation USING MESSAGE = 'Immutable OAuth scope';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER oauth_clients_immutable_scope BEFORE UPDATE OF scope ON oauth_clients
FOR EACH ROW EXECUTE FUNCTION guard_oauth_scope();
--> statement-breakpoint
CREATE TRIGGER oauth_requests_immutable_scope BEFORE UPDATE OF scope ON oauth_requests
FOR EACH ROW EXECUTE FUNCTION guard_oauth_scope();
--> statement-breakpoint
CREATE TRIGGER oauth_connections_immutable_scope BEFORE UPDATE OF scope ON oauth_connections
FOR EACH ROW EXECUTE FUNCTION guard_oauth_scope();
--> statement-breakpoint
-- A writer that omits the column may only create children of legacy clients.
-- The CHECKs above already require distinct canonical tokens on each side.
CREATE FUNCTION guard_oauth_client_scope() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.client_id IS DISTINCT FROM NEW.client_id THEN
      RAISE check_violation USING MESSAGE = 'Immutable OAuth client binding';
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM "public"."oauth_clients" c WHERE c.id = NEW.client_id
      AND string_to_array(NEW.scope, ' ') <@ string_to_array(c.scope, ' ')
  ) THEN
    RAISE check_violation USING MESSAGE = 'OAuth scope outside client registration';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER oauth_requests_client_scope BEFORE INSERT OR UPDATE OF client_id ON oauth_requests
FOR EACH ROW EXECUTE FUNCTION guard_oauth_client_scope();
--> statement-breakpoint
CREATE TRIGGER oauth_connections_client_scope BEFORE INSERT OR UPDATE OF client_id ON oauth_connections
FOR EACH ROW EXECUTE FUNCTION guard_oauth_client_scope();
