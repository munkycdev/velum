-- Messages are immutable once persisted (TechnicalDesign.md: "Messages are
-- immutable once persisted, ordered by explicit sequence number"), and
-- summaries are append-only — a new version supersedes rather than rewrites.
-- Enforced in the database so no future code path can quietly violate it.
--
-- summaries.is_current is the one permitted update: superseding a version
-- flips it off. Everything else about a summary row is frozen.
CREATE TRIGGER messages_no_update BEFORE UPDATE ON messages
BEGIN
  SELECT RAISE(ABORT, 'messages are immutable once persisted');
END;
--> statement-breakpoint
CREATE TRIGGER messages_no_delete BEFORE DELETE ON messages
BEGIN
  SELECT RAISE(ABORT, 'messages are immutable once persisted');
END;
--> statement-breakpoint
CREATE TRIGGER summaries_content_immutable BEFORE UPDATE ON summaries
WHEN
  OLD.content <> NEW.content
  OR OLD.version <> NEW.version
  OR OLD.conversation_id <> NEW.conversation_id
  OR OLD.model <> NEW.model
BEGIN
  SELECT RAISE(ABORT, 'summaries are append-only: supersede with a new version');
END;
--> statement-breakpoint
CREATE TRIGGER summaries_no_delete BEFORE DELETE ON summaries
BEGIN
  SELECT RAISE(ABORT, 'summaries are append-only');
END;
