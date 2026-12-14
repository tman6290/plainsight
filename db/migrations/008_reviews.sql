-- 008: coordinator reviews (docs/ARCHITECTURE.md sections 3.1 and 5,
-- docs/RED_LINES.md rule 4 and "The tool does not ... delete a report").
-- A migration that already ran stays as written. Fix a mistake with a new one.
--
-- Append-only. One row per decision: confirm, correct, merge or reject. A
-- later review supersedes an earlier one and both stay. The AI's suggestion
-- lives in ai_outputs and the report's signed columns are never rewritten: a
-- reader can always tell what the observer signed, what a model suggested
-- and what a person decided.
--
-- A review names a coordinator (staff of the observer group), never an
-- observer. No export carries the coordinator.

CREATE TABLE reviews (
  review_id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  report_id        uuid NOT NULL REFERENCES reports (report_id),
  coordinator_id   bigint NOT NULL REFERENCES coordinators (coordinator_id),
  action           text NOT NULL CHECK (action IN ('confirm', 'correct', 'merge', 'reject')),
  -- The coordinator's decision. An id from categories.json; the API checks it.
  category         text,
  severity         smallint CHECK (severity BETWEEN 0 AND 4),
  -- What the AI suggested at the time, kept beside the human value.
  ai_category      text,
  ai_severity      smallint CHECK (ai_severity BETWEEN 0 AND 4),
  -- The coordinator's English text when the machine translation was wrong.
  -- The machine's own text stays in ai_outputs.
  translation_text text CHECK (char_length(translation_text) <= 8000),
  -- Merge: the report this one describes the same incident as. Both stay.
  merged_into      uuid REFERENCES reports (report_id),
  -- Reject: a code from the short list, and optional free text.
  reason_code      text CHECK (reason_code ~ '^[a-z_]{1,40}$'),
  reason_note      text CHECK (char_length(reason_note) <= 500),
  -- The review this one replaces.
  supersedes       bigint REFERENCES reviews (review_id),
  -- Set by the API, to the millisecond, so the hashed text reads back the same.
  created_at       timestamptz(3) NOT NULL,
  CHECK (merged_into IS NULL OR merged_into <> report_id),
  CHECK ((action = 'merge') = (merged_into IS NOT NULL)),
  CHECK ((action = 'reject') = (reason_code IS NOT NULL)),
  CHECK (reason_note IS NULL OR action = 'reject'),
  CHECK (translation_text IS NULL OR action = 'correct'),
  -- Confirm, correct and merge carry a decision. Reject carries none.
  CHECK ((action = 'reject') = (category IS NULL)),
  CHECK ((category IS NULL) = (severity IS NULL))
);

CREATE INDEX reviews_report_idx ON reviews (report_id, review_id DESC);

-- No role changes or removes a review, the owner included. (An owner can
-- drop a trigger. Each review's hash sits in the audit log, and the tamper
-- check compares the two.)
CREATE FUNCTION reviews_refuse_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'reviews is append-only: % refused', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER reviews_no_update_or_delete
  BEFORE UPDATE OR DELETE ON reviews
  FOR EACH ROW EXECUTE FUNCTION reviews_refuse_change();

CREATE TRIGGER reviews_no_truncate
  BEFORE TRUNCATE ON reviews
  FOR EACH STATEMENT EXECUTE FUNCTION reviews_refuse_change();

-- The API adds rows and reads them.
REVOKE UPDATE, DELETE ON reviews FROM plainsight_api;

-- Audio deletion after review reads this (prompt 06, S5.4).
CREATE INDEX reports_audio_kept_idx ON reports (report_id) WHERE audio_path IS NOT NULL;
