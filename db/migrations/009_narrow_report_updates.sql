-- The API changes one column of a stored report: audio_path, which the
-- retention sweep clears when it deletes a recording (S5.4). Every other
-- column holds what the observer signed, or what the server recorded on
-- arrival. Migration 005 gave the API role UPDATE on the whole table; this
-- narrows it to that one column, so a compromised API cannot rewrite a
-- report. The tamper check still catches an edit made by the owner role.
REVOKE UPDATE ON reports FROM plainsight_api;
GRANT UPDATE (audio_path) ON reports TO plainsight_api;
