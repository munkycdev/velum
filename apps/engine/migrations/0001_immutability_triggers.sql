-- Sources are immutable and events are append-only (AGENTS.md rule 3;
-- TechnicalDesign.md event-log discipline). Enforced in the database itself so
-- no code path — including future ones — can violate it quietly.
CREATE TRIGGER sources_no_update BEFORE UPDATE ON sources
BEGIN
  SELECT RAISE(ABORT, 'sources are immutable');
END;
--> statement-breakpoint
CREATE TRIGGER sources_no_delete BEFORE DELETE ON sources
BEGIN
  SELECT RAISE(ABORT, 'sources are immutable');
END;
--> statement-breakpoint
CREATE TRIGGER events_no_update BEFORE UPDATE ON events
BEGIN
  SELECT RAISE(ABORT, 'events are append-only');
END;
--> statement-breakpoint
CREATE TRIGGER events_no_delete BEFORE DELETE ON events
BEGIN
  SELECT RAISE(ABORT, 'events are append-only');
END;
