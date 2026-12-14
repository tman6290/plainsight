-- 001: polling units and reports.
-- A migration that already ran stays as written. Fix a mistake with a new one.
--
-- Privacy (docs/RED_LINES.md, docs/SECURITY.md S5.1): no column here holds an
-- observer's name, phone number, email, IP address, user agent or coordinates.
-- A schema test in apps/api enforces the column list.

-- The organisers' fictional polling units (SIM-#####). Reference data only:
-- registered_voters and the other starter columns stay out, the app has no use
-- for them.
CREATE TABLE polling_units (
  pu_id            text PRIMARY KEY CHECK (pu_id ~ '^SIM-[0-9]{5}$'),
  zone             text NOT NULL,
  state            text NOT NULL,
  lga              text NOT NULL,
  ward             text NOT NULL,
  settlement       text NOT NULL,
  network_coverage text NOT NULL
);

CREATE TABLE reports (
  -- UUIDv7 generated on the phone, so a repeated upload is safe.
  report_id         uuid PRIMARY KEY,
  -- Hex SHA-256 of the device public key. Null until prompt 04 adds enrolment.
  device_id         text CHECK (device_id ~ '^[0-9a-f]{64}$'),
  pu_id             text NOT NULL REFERENCES polling_units (pu_id),
  -- Phone clock.
  captured_at       timestamptz NOT NULL,
  -- Server clock.
  received_at       timestamptz NOT NULL DEFAULT now(),
  input_mode        text NOT NULL CHECK (input_mode IN ('voice', 'text')),
  language_hint     text,
  text              text,
  audio_sha256      text CHECK (audio_sha256 ~ '^[0-9a-f]{64}$'),
  audio_mime        text,
  -- File name inside AUDIO_DIR, derived from the hash. Null once the audio is
  -- deleted after review (prompt 06); the hash stays.
  audio_path        text,
  -- RFC 8785 canonical JSON of the payload exactly as hashed (and, from prompt
  -- 04, as signed), with its SHA-256. The tamper check recomputes one from the
  -- other.
  payload_canonical text NOT NULL,
  payload_sha256    text NOT NULL CHECK (payload_sha256 ~ '^[0-9a-f]{64}$'),
  -- Device signature over payload_canonical. Null until prompt 04.
  signature         text,
  status            text NOT NULL DEFAULT 'received' CHECK (status IN ('received')),
  CHECK ((audio_sha256 IS NULL) = (audio_mime IS NULL))
);

CREATE INDEX reports_received_at_idx ON reports (received_at DESC, report_id DESC);
CREATE INDEX reports_pu_id_idx ON reports (pu_id);
