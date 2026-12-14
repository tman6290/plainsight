-- 003: coordinator accounts and their sessions.
-- A migration that already ran stays as written. Fix a mistake with a new one.
--
-- Coordinators are staff of the observer group, never observers. A username
-- is a handle such as admin-01; the table holds no email and no phone number.
-- No account ships with the repo: a CLI script creates the first admin (S2.2).

CREATE TABLE coordinators (
  coordinator_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username       text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9][a-z0-9._-]{2,31}$'),
  -- argon2id in PHC string form, parameters included (S2.1).
  password_hash  text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
  role           text NOT NULL CHECK (role IN ('coordinator', 'admin')),
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- Sessions live on the server (S2.4). The cookie holds a random id and this
-- table holds its SHA-256, so a read of the table opens no session.
CREATE TABLE sessions (
  session_sha256 text PRIMARY KEY CHECK (session_sha256 ~ '^[0-9a-f]{64}$'),
  coordinator_id bigint NOT NULL REFERENCES coordinators (coordinator_id),
  csrf_token     text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  last_seen_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sessions_coordinator_idx ON sessions (coordinator_id);
