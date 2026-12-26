-- The public log names a device by a keyed hash of its id, never by the id
-- (docs/ARCHITECTURE.md, section 3.2). Anyone can recompute a plain device id
-- from a signature, or test one against a payload hash, so publishing it let
-- a reader of the log trace reports to a phone.
--
-- One random 32-byte key for the life of the database, made here so that no
-- deployment needs a new setting. Keep it: with another key the tamper check
-- cannot match a device to its entry and reports device_not_in_log.
CREATE TABLE audit_device_key (
  only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  secret   bytea NOT NULL CHECK (octet_length(secret) = 32)
);

-- gen_random_uuid() draws on the server's strong random source: two of them
-- give 244 random bits.
INSERT INTO audit_device_key (secret)
VALUES (sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')));

-- The API reads the key and cannot change it.
REVOKE INSERT, UPDATE, DELETE ON audit_device_key FROM plainsight_api;
