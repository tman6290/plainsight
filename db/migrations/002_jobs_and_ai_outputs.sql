-- 002: the AI job queue and the AI's suggestions.
-- A migration that already ran stays as written. Fix a mistake with a new one.
--
-- Human decisions live elsewhere (the reviews table, prompt 06). Each value in
-- ai_outputs is a suggestion from a model, stored with the model that made it.

-- One job per report. The worker claims a row with FOR UPDATE SKIP LOCKED.
CREATE TABLE jobs (
  job_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  report_id    uuid NOT NULL UNIQUE REFERENCES reports (report_id),
  state        text NOT NULL DEFAULT 'queued'
                 CHECK (state IN ('queued', 'running', 'succeeded', 'failed')),
  attempts     integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts >= 1),
  -- A retry waits until this time.
  run_after    timestamptz NOT NULL DEFAULT now(),
  started_at   timestamptz,
  finished_at  timestamptz,
  -- A short code such as ai_unreachable. Never report text, never a file path.
  last_error   text CHECK (last_error ~ '^[a-z0-9_]{1,40}$'),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX jobs_queue_idx ON jobs (run_after, job_id) WHERE state = 'queued';

CREATE TABLE ai_outputs (
  report_id                 uuid PRIMARY KEY REFERENCES reports (report_id),
  -- Null for a typed report.
  transcript_text           text,
  transcript_language       text,
  transcript_model_id       text,
  transcript_model_version  text,
  -- Null when the report is in English or the translation was skipped.
  translation_text          text,
  translation_model_id      text,
  translation_model_version text,
  -- Null when the model abstained. The id comes from categories.json; the API
  -- checks it before the insert.
  category                  text,
  severity                  smallint CHECK (severity BETWEEN 0 AND 4),
  confidence                real NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  reason                    text NOT NULL,
  triage_model_id           text NOT NULL,
  triage_model_version      text NOT NULL,
  abstained                 boolean NOT NULL,
  timings_ms                jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at                timestamptz NOT NULL DEFAULT now(),
  CHECK ((transcript_text IS NULL) = (transcript_model_id IS NULL)),
  CHECK ((translation_text IS NULL) = (translation_model_id IS NULL)),
  -- An abstention carries no suggestion.
  CHECK (NOT abstained OR (category IS NULL AND severity IS NULL)),
  CHECK (abstained OR (category IS NOT NULL AND severity IS NOT NULL))
);
