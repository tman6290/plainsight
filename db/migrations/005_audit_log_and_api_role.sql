-- 005: the hash-chained audit log, and a database role for the API with
-- fewer rights than the owner (docs/ARCHITECTURE.md section 3.2,
-- docs/SECURITY.md S4.4, S4.5, S4.9, S10.2).
-- A migration that already ran stays as written. Fix a mistake with a new one.

-- One entry per event. Append-only.
--   entry_hash = SHA-256( prev_hash || UTF-8( canonical_json(
--                  {seq, event_type, subject_id, payload, created_at}) ) )
-- prev_hash enters as 32 raw bytes; the first entry uses 32 zero bytes. The
-- API computes the hash (RFC 8785 has no SQL form) and the tamper check
-- recomputes it.
CREATE TABLE audit_log (
  seq        bigint PRIMARY KEY CHECK (seq >= 1),
  -- Hex SHA-256.
  prev_hash  text NOT NULL CHECK (prev_hash ~ '^[0-9a-f]{64}$'),
  entry_hash text NOT NULL UNIQUE CHECK (entry_hash ~ '^[0-9a-f]{64}$'),
  event_type text NOT NULL CHECK (event_type ~ '^[a-z_]+\.[a-z_]+$'),
  -- A device id, a report id or a log position. Never a person.
  subject_id text NOT NULL,
  -- Ids, hashes, times and flags (S4.9). No report text, no name.
  payload    jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  -- Set by the API, to the millisecond, so the hashed text reads back the same.
  created_at timestamptz(3) NOT NULL
);

CREATE INDEX audit_log_subject_idx ON audit_log (subject_id, event_type);

-- An entry must extend the head: the next seq, and the head's hash as
-- prev_hash. Two writers that race cannot fork the chain: the API takes a
-- lock first, and if one ever skipped it, this check and the primary key
-- refuse the second entry.
CREATE FUNCTION audit_log_check_append() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  head_seq  bigint;
  head_hash text;
BEGIN
  SELECT seq, entry_hash INTO head_seq, head_hash
    FROM audit_log ORDER BY seq DESC LIMIT 1;
  IF NOT FOUND THEN
    IF NEW.seq <> 1 OR NEW.prev_hash <> repeat('0', 64) THEN
      RAISE EXCEPTION 'audit_log: the first entry must have seq 1 and a zero prev_hash';
    END IF;
  ELSIF NEW.seq <> head_seq + 1 OR NEW.prev_hash <> head_hash THEN
    RAISE EXCEPTION 'audit_log: entry % does not extend the head at %', NEW.seq, head_seq;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER audit_log_append_only_at_head
  BEFORE INSERT ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_check_append();

-- No role changes or removes an entry, the owner included. (An owner can
-- drop a trigger. The chain test and the checkpoints catch what follows.)
CREATE FUNCTION audit_log_refuse_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only: % refused', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER audit_log_no_update_or_delete
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_refuse_change();

CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_refuse_change();

-- The API's rights, held by a group role with no login and no password.
-- `npm run db:migrate` creates the login role named in API_DATABASE_URL and
-- makes it a member. Migrations run as the owner (DATABASE_URL).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'plainsight_api') THEN
    CREATE ROLE plainsight_api NOLOGIN;
  END IF;
END;
$$;

GRANT USAGE ON SCHEMA public TO plainsight_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO plainsight_api;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO plainsight_api;
-- Tables that later migrations create get the same rights; each such
-- migration takes back what its table must not allow.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO plainsight_api;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO plainsight_api;

-- S4.5: INSERT and SELECT on the log, nothing else.
REVOKE UPDATE, DELETE ON audit_log FROM plainsight_api;
-- No delete for reports (red line 7), devices or AI outputs.
REVOKE DELETE ON reports, devices, ai_outputs FROM plainsight_api;
-- The API has no business with the migration record.
REVOKE ALL ON schema_migrations FROM plainsight_api;
