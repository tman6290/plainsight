-- 004: invites, devices, and signed reports.
-- A migration that already ran stays as written. Fix a mistake with a new one.
--
-- Privacy (docs/RED_LINES.md, docs/SECURITY.md S1.5): a device row holds a
-- public key and timestamps. No name, no label, no user agent, no address,
-- and no link to the invite that enrolled it.

-- A single-use invite. The code itself is never stored (S1.1).
CREATE TABLE invites (
  invite_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code_sha256 text NOT NULL UNIQUE CHECK (code_sha256 ~ '^[0-9a-f]{64}$'),
  created_by  bigint NOT NULL REFERENCES coordinators (coordinator_id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz
);

CREATE TABLE devices (
  -- Hex SHA-256 of the public key in SPKI DER form.
  device_id   text PRIMARY KEY CHECK (device_id ~ '^[0-9a-f]{64}$'),
  -- ECDSA P-256, SPKI DER.
  public_key  bytea NOT NULL,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  -- A revoked device files nothing new. Its earlier reports stay (S1.6).
  revoked_at  timestamptz,
  revoked_by  bigint REFERENCES coordinators (coordinator_id),
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);

-- Reports filed before this migration carry no device and no signature. They
-- were development rows made from synthetic data, and Tofa agreed to clear
-- them (1 Dec 2026) so that each stored report is a signed one.
DELETE FROM ai_outputs;
DELETE FROM jobs;
DELETE FROM reports;

ALTER TABLE reports
  ALTER COLUMN device_id SET NOT NULL,
  ALTER COLUMN signature SET NOT NULL,
  ADD CONSTRAINT reports_device_fk FOREIGN KEY (device_id) REFERENCES devices (device_id),
  -- Raw r||s (IEEE P1363), 64 bytes, base64url.
  ADD CONSTRAINT reports_signature_format CHECK (signature ~ '^[A-Za-z0-9_-]{86}$');

CREATE INDEX reports_device_idx ON reports (device_id, received_at DESC);
