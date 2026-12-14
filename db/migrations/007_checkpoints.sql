-- 007: signed checkpoints of the audit log (docs/ARCHITECTURE.md section 3.2,
-- docs/SECURITY.md S4.8).
-- A migration that already ran stays as written. Fix a mistake with a new one.

-- The server signs {seq, head_hash, issued_at}: "the log held this entry at
-- this position at this time". Published outside the server and kept on
-- observers' phones, a checkpoint makes a later rewrite of the log visible.
CREATE TABLE checkpoints (
  -- The position in the log that the checkpoint covers. One per position.
  seq           bigint PRIMARY KEY REFERENCES audit_log (seq),
  head_hash     text NOT NULL CHECK (head_hash ~ '^[0-9a-f]{64}$'),
  issued_at     timestamptz(3) NOT NULL,
  server_key_id text NOT NULL REFERENCES server_keys (server_key_id),
  -- Server signature over the canonical JSON of the three fields above.
  signature     text NOT NULL CHECK (signature ~ '^[A-Za-z0-9_-]{86}$')
);

REVOKE UPDATE, DELETE ON checkpoints FROM plainsight_api;
