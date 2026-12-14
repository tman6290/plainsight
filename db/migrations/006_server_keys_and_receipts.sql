-- 006: server signing keys and signed receipts (docs/ARCHITECTURE.md section
-- 3.2, docs/SECURITY.md S4.2, S4.7).
-- A migration that already ran stays as written. Fix a mistake with a new one.

-- Each public key the server has signed with. The private key lives in a
-- file outside the repo and never in the database. A receipt names its key by
-- id, so a receipt signed before a key change still verifies (S4.7).
CREATE TABLE server_keys (
  -- Hex SHA-256 of the public key in SPKI DER form.
  server_key_id text PRIMARY KEY CHECK (server_key_id ~ '^[0-9a-f]{64}$'),
  -- ECDSA P-256, SPKI DER.
  public_key    bytea NOT NULL,
  first_seen_at timestamptz(3) NOT NULL DEFAULT now()
);

-- One receipt per report, written in the transaction that stores the report
-- and its report.received entry. Stored whole, so a repeated upload gets the
-- same bytes back (S4.2).
CREATE TABLE receipts (
  report_id         uuid PRIMARY KEY REFERENCES reports (report_id),
  audit_seq         bigint NOT NULL UNIQUE REFERENCES audit_log (seq),
  -- RFC 8785 canonical JSON of receipt v1, exactly as signed.
  receipt_canonical text NOT NULL,
  server_key_id     text NOT NULL REFERENCES server_keys (server_key_id),
  -- Server signature over receipt_canonical: raw r||s, base64url.
  signature         text NOT NULL CHECK (signature ~ '^[A-Za-z0-9_-]{86}$')
);

-- The API adds rows and reads them. It changes and removes none.
REVOKE UPDATE, DELETE ON server_keys, receipts FROM plainsight_api;
