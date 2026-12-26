# API Reference: Plain Sight API v1

Follows the organisers' template (`docs/05_templates/API_REFERENCE_TEMPLATE.md`, CC BY 4.0, Rise Networks), copied at commit `47ea94a`. Owner: Tofa. Status on 24 Dec 2026: each endpoint the API serves. The last change to an endpoint is of 18 Dec 2026 (changelog at the end). Claude Code updates this file in the same commit as any endpoint change.

Base URL: `http://localhost:4000` in development. The two front ends reach it through their own origin: each dev server proxies `/v1` to the API. In Docker Compose the API publishes no port; nginx in the web container passes `/v1` to it from `http://localhost:5173` (observer app) and `http://localhost:5174` (dashboard). Format: JSON, UTF-8.

Auth: two schemes that never mix.

- **Observers** sign each report with the phone's device key. A phone gets its key enrolled once, with a single-use invite. No cookie, no token.
- **Coordinators** sign in with a username and password and hold a server-side session. The cookie is `__Host-ps_session` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`). A session ends after 30 idle minutes or 12 hours. Each `POST` and `DELETE` on a dashboard route must carry an `Origin` header that names one of the two front ends and, once signed in, the `X-CSRF-Token` header with the token from the session response.
- A device signature opens no dashboard route. A session files no report.

## Conventions

- Errors: `{"error": {"code": "string", "message": "string"}}`. No stack trace, SQL or file path.
- Versioning: `/v1`.
- Timestamps: ISO 8601, UTC.
- Limits: 5 MB per audio file, 64 KB for the payload field, 120 seconds per recording.
- Rate limits, per minute: 120 report uploads across the API (`REPORTS_PER_MINUTE`), 20 per device (`DEVICE_REPORTS_PER_MINUTE`), 30 enrolment attempts (`ENROLMENTS_PER_MINUTE`), 30 sign-in attempts (`SIGN_INS_PER_MINUTE`). Five failed sign-ins for one username start a lock of 30 seconds that doubles with each further failure, up to 15 minutes. The API reads no client address, so no limit inside it keys on one.
- Limits per client address, in the web container's nginx only: 20 requests a second on `/v1` (burst 60), 10 a minute on `POST /v1/session` and `POST /v1/devices` together (burst 5), 30 a minute on `POST /v1/reports` (burst 20). A refused request gets `429` with the code `rate_limited`, in the house error format. nginx forwards no client address to the API and writes no access log. Behind Docker Desktop, or behind another proxy, every client shares one address.
- Unknown fields fail validation.

## Endpoints

### `GET /v1/health`

Returns `{"status":"ok","version":"0.1.0"}`.

### `GET /v1/polling-units`

The organisers' 900 fictional polling units, as rows of strings, with an `ETag`. The observer app downloads the list once and filters it on the phone.

Response `200`

```json
{
  "fields": ["pu_id", "zone", "state", "lga", "ward", "settlement", "network_coverage"],
  "rows": [["SIM-00001", "North Central", "Benue", "Benue LGA-1", "Benue L1-W1", "urban", "none"]]
}
```

Send `If-None-Match` with the last `ETag` to get `304` when nothing changed.

### `POST /v1/reports`

Files a report. Observer route: the device signature is the credential. Body: `multipart/form-data` with three parts.

| Part | Type | Required | Description |
| --- | --- | --- | --- |
| `payload` | text field, JSON | yes | The report payload, v1 (below) |
| `signature` | text field | yes | ECDSA P-256 with SHA-256 over the UTF-8 bytes of the payload's RFC 8785 canonical form. Raw `r\|\|s` (IEEE P1363), 64 bytes, base64url without padding: 86 characters. |
| `audio` | file | for a voice report | The recording: WebM or MP4, 5 MB and 120 seconds at most |

Payload, v1 (`docs/ARCHITECTURE.md`, section 3.2):

```json
{
  "v": 1,
  "report_id": "0193f1c2-7a10-7c3e-9b1a-2f4e6d8a0b1c",
  "device_id": "5f2c0b7e9a3d41c8a6e0d9b3f17c2e4a8b6d0f1e3c5a7928b4d6f0a1c3e5b7d9",
  "pu_id": "SIM-00129",
  "captured_at": "2026-12-03T09:15:00Z",
  "input_mode": "voice",
  "language_hint": "ha",
  "text": null,
  "audio_sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "audio_mime": "audio/webm;codecs=opus"
}
```

| Field | Type | Description |
| --- | --- | --- |
| `v` | number | Always `1` |
| `report_id` | string | UUIDv7, generated on the phone. Makes a repeated upload safe. |
| `device_id` | string or null | Hex SHA-256 of the device public key. Null until prompt 04. |
| `pu_id` | string | A `SIM-#####` id from the polling unit list |
| `captured_at` | string | Phone clock, ISO 8601 UTC with `Z`, at most three decimals of a second |
| `input_mode` | string | `voice` or `text` |
| `language_hint` | string or null | `ha`, `yo`, `ig`, `pcm` or `en` |
| `text` | string or null | The typed report, or a note beside a voice clip. 2,000 characters at most. Required for `text` mode. |
| `audio_sha256` | string or null | Hex SHA-256 of the audio bytes. Required for `voice` mode, null for `text` mode. |
| `audio_mime` | string or null | `audio/webm` or `audio/mp4`, with an optional `;codecs=` parameter |

The server validates the payload, compares the audio with `audio_sha256`, checks the file's first bytes against `audio_mime`, measures its length, then stores the RFC 8785 canonical form of the payload with its SHA-256.

Response `201` (new report) or `200` (the same `report_id` with the same payload, already stored):

```json
{
  "report": {
    "report_id": "0193f1c2-7a10-7c3e-9b1a-2f4e6d8a0b1c",
    "payload_sha256": "<64 hex characters>",
    "received_at": "2026-12-03T09:21:07.412Z",
    "status": "received"
  },
  "receipt": {
    "v": 1,
    "report_id": "0193f1c2-7a10-7c3e-9b1a-2f4e6d8a0b1c",
    "payload_sha256": "<64 hex characters>",
    "received_at": "2026-12-03T09:21:07.412Z",
    "audit_seq": 412,
    "audit_entry_hash": "<64 hex characters>",
    "server_key_id": "<64 hex characters>"
  },
  "signature": "<86 base64url characters>"
}
```

`receipt` is receipt v1 (`docs/ARCHITECTURE.md`, section 3.2). `signature` is the server key's signature over the canonical form of `receipt`. The server writes the report, its `report.received` audit entry and the receipt in one transaction. A repeated upload returns the same receipt, byte for byte.

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `invalid_request` | The payload or the form failed validation. The message names the fields, never their content. |
| 400 | `invalid_json` | The payload field is not JSON |
| 400 | `captured_in_future` | `captured_at` lies more than 5 minutes ahead of the server clock. A late report passes. |
| 401 | `unknown_device` | No enrolled device has this `device_id` |
| 401 | `bad_signature` | The signature does not verify against the device's key |
| 403 | `device_revoked` | An admin revoked the device. Its earlier reports stay. |
| 400 | `unknown_polling_unit` | No such `pu_id` |
| 400 | `audio_missing`, `audio_unexpected` | The payload and the file part disagree |
| 400 | `audio_hash_mismatch` | The audio does not match `audio_sha256` |
| 400 | `invalid_audio`, `audio_too_long` | The file holds no readable audio, or runs past 120 seconds |
| 409 | `report_conflict` | The same `report_id` arrived with a different payload |
| 413 | `audio_too_large`, `payload_too_large` | Over the size limits |
| 415 | `unsupported_media_type`, `unsupported_audio` | Not multipart, or not WebM or MP4 |
| 429 | `rate_limited` | Too many uploads this minute, for the API or for this device |
| 503 | `media_check_unavailable` | The server has no `ffprobe` to check audio |

### `GET /v1/reports`

Needs a coordinator session; `401 not_signed_in` without one. The ranked review queue (prompt 06). Sent with `Cache-Control: no-store`.

Query, each optional; an unknown key is a `400`:

| Key | Values |
| --- | --- |
| `view` | `waiting` (default: not reviewed), `manual` (not reviewed, and the AI gave no suggestion), `reviewed` (newest decision first), `all` |
| `state`, `lga` | A state or LGA name as the polling-unit list spells it |
| `category` | A category id from `categories.json`. Matches the coordinator's category once reviewed, the AI's before. |
| `status` | `received`, `in_review`, `confirmed`, `corrected`, `merged`, `rejected` |
| `language` | `ha`, `yo`, `ig`, `pcm`, `en`: the observer's choice, or what the speech model heard |
| `page`, `page_size` | Default 1 and 50; `page_size` 100 at most |

Ranking, for `waiting`, `manual` and `all`: one rule, `rankOf` in `packages/shared/src/review.ts`. Unreviewed reports first; then suggested severity, highest first, with a report the AI gave no suggestion for just under severity 4; then a confidence under 0.75 first; then more linked reports first; then the longest wait first. The API ranks the 5,000 most recent reports.

Response `200`

```json
{
  "reports": [
    {
      "report_id": "0193f1c2-7a10-7c3e-9b1a-2f4e6d8a0b1c",
      "pu_id": "SIM-00129",
      "state": "Plateau",
      "lga": "Plateau LGA-2",
      "ward": "Plateau L2-W3",
      "captured_at": "2026-12-03T09:15:00.000Z",
      "received_at": "2026-12-03T09:21:07.412Z",
      "input_mode": "voice",
      "language_hint": "ha",
      "text": null,
      "has_audio": true,
      "audio_mime": "audio/webm;codecs=opus",
      "status": "received"
    }
  ],
  "page": 1,
  "page_size": 50,
  "total": 1,
  "counts": { "waiting": 1, "manual": 0, "reviewed": 0 },
  "filters": { "states": ["Plateau"], "lgas": [{ "state": "Plateau", "lga": "Plateau LGA-2" }] },
  "window_minutes": 60
}
```

Each report also carries (prompt 06):

- `language`: the observer's choice, or the language the speech model heard.
- `audio_deleted`: true once the recording went after review. `has_audio` is then false; the audio hash stays in the signed payload.
- `status`: `received` (the AI is still working), `in_review` (waiting for a coordinator), or the latest review's outcome: `confirmed`, `corrected`, `merged`, `rejected`.
- `review`: the latest review (see `POST /v1/reports/:id/reviews`), or null.
- `category`, `severity`: the coordinator's values once reviewed (null after a rejection), the AI's before.
- `linked_count`: reports linked to this one by the corroboration rule.
- `rank_reason`: why the report sits where it does, in words: `"Severity 4, 2 linked reports"`, `"No severity yet: a person should look soon"`.

The response carries no device id, no file path and no canonical payload.

Each report also carries `ai`: the state of its AI job and, once the job succeeds, the AI's suggestions. Each value is a suggestion from a model. A coordinator decides.

```json
"ai": {
  "state": "succeeded",
  "transcript": { "text": "…", "language": "ha", "model_id": "hf-audio/omniasr-ctc-1b-v2", "model_version": "9e5b822c…" },
  "translation_en": { "text": "…", "model_id": "google/madlad400-3b-mt", "model_version": "fa184c67…" },
  "triage": {
    "category": "equipment_failure",
    "severity": 3,
    "confidence": 0.9013,
    "reason": "Reads like equipment failure: Accreditation or other election equipment stopped working or malfunctioned.",
    "abstained": false,
    "model_id": "plainsight/tfidf-logreg-baseline",
    "model_version": "sklearn-1.9.1+data.06ebced5792c"
  }
}
```

- `state`: `queued`, `running`, `succeeded` or `failed`. A job gets three attempts, then `failed`.
- `transcript` is null for a typed report. `translation_en` is null for English and Pidgin, which pass through.
- `triage.abstained: true` means no suggestion: `category` and `severity` are null and the dashboard shows "Needs manual review". The API turns a category outside `categories.json` into an abstention before it stores anything.
- `ai` is null for a report filed before the job queue existed.

### `GET /v1/reports/:id/audio`

Needs a coordinator session. Streams the recording as `audio/webm` or `audio/mp4` with `X-Content-Type-Options: nosniff` and `Cache-Control: no-store`. Supports byte ranges. `404` when the report has no audio.

### `GET /v1/reports/:id`

Needs a coordinator session. One report for the review desk, with `Cache-Control: no-store`. `404 not_found` for an unknown id.

```json
{
  "report": { "…": "the queue item, as in GET /v1/reports" },
  "reviews": [{ "review_id": 2, "action": "reject", "supersedes": 1, "…": "…" }],
  "related": [
    { "report_id": "…", "captured_at": "…", "category": "intimidation", "status": "in_review", "snippet": "Men at the entrance are telling people…", "linked": true }
  ],
  "audit_seq": 61,
  "payload_sha256": "…",
  "retention_hours": 24,
  "window_minutes": 60,
  "queue": { "position": 2, "waiting": 10, "next_report_id": "…" }
}
```

- `reviews`: every review of the report, newest first. A later review supersedes an earlier one; both stay.
- `related`: reports linked by the rule (`linked: true`) first, then other reports from the same polling unit, which the merge picker offers. At most 20. `snippet` is the English text cut to 160 characters.
- `audit_seq`: the position of the report's `report.received` entry in the log.

### `POST /v1/reports/:id/reviews`

Needs a coordinator session (coordinator or admin), the CSRF token and an allowed `Origin`. Writes one row to `reviews` and one audit entry, in one transaction. Nothing changes the report itself.

Each body names the newest review the coordinator saw, `expected_latest_review_id` (null for none). If another coordinator decided in the meantime, the answer is `409 review_conflict` and the API writes nothing.

```json
{ "action": "confirm", "expected_latest_review_id": null }
{ "action": "correct", "category": "intimidation", "severity": 4, "translation_text": "Corrected English, or null", "expected_latest_review_id": null }
{ "action": "merge", "merged_into": "<another report id>", "category": "intimidation", "severity": 4, "expected_latest_review_id": null }
{ "action": "reject", "reason_code": "test_report", "reason_note": "Optional words, 500 characters at most", "expected_latest_review_id": null }
```

- **Confirm** accepts the AI's category and severity as they stand. `409 no_suggestion` when the AI gave none.
- **Correct** sets another category or severity, or a corrected English text. The review stores the AI's values beside the human ones. `400 nothing_corrected` when nothing differs from the suggestion.
- **Merge** marks the report as the same incident as `merged_into`. Both reports stay. `400 unknown_report` for an unknown target; a report cannot merge with itself.
- **Reject** needs a `reason_code`: `duplicate`, `not_an_incident`, `unclear`, `test_report`, `wrong_unit` or `other`. `other` needs a `reason_note` (`400 reason_needed`). The report stays, marked rejected. The observer sees the code, never the note.

Response `201`: `{"review": {"review_id", "report_id", "action", "reviewed_by", "category", "severity", "ai_category", "ai_severity", "translation_text", "merged_into", "reason_code", "reason_note", "supersedes", "created_at"}}`. `reviewed_by` is the coordinator's username, shown on the dashboard only.

The audit entry (`review.confirmed`, `review.corrected`, `review.merged` or `review.rejected`) holds the review id, the coordinator's row id, the review's SHA-256 and the time. No category, reason or text.

No route changes or deletes a review or a report.

### `GET /v1/reports/status`

For the observer app. No session: a signed request from the device (signed request v1, `docs/ARCHITECTURE.md` section 3.2). Four headers:

| Header | Value |
| --- | --- |
| `X-PS-Device` | The device id |
| `X-PS-Timestamp` | ISO 8601 UTC, within 5 minutes of the server's clock |
| `X-PS-Nonce` | 16 random bytes, base64url. Single use. |
| `X-PS-Signature` | The device's signature over the canonical JSON of `{"v":1,"purpose":"request","method":"GET","path":"/v1/reports/status","device_id","timestamp","nonce"}`: raw `r||s`, base64url |

Response `200`, with `Cache-Control: no-store`: the 500 newest reports of this device and no other.

```json
{ "reports": [{ "report_id": "…", "status": "rejected", "reason_code": "test_report" }] }
```

No report text, no note, no category (S3.10). Errors: `401 bad_signature` (missing, malformed or wrong signature, or an unknown device), `401 stale_request`, `401 replayed_request`, `403 device_revoked` (after a valid signature), `429 rate_limited` (`DEVICE_STATUS_READS_PER_MINUTE`, default 30, per device).

### `POST /v1/exports`

Needs a coordinator session, the CSRF token and an allowed `Origin`. Exports every reviewed report as a file download (`Content-Disposition: attachment`), with `Cache-Control: no-store`. Each export writes an `export.created` audit entry with the file's SHA-256, also sent as `X-Export-Sha256`; `X-Export-Count` gives the number of rows.

Body: `{"format": "csv" | "json", "masked": true}`. `masked` defaults to true. `masked: false` needs the admin role (`403 admin_only`).

Each row holds exactly: `report_id`, `pu_id`, `state`, `lga`, `captured_at`, `received_at`, `language`, `text_en` (the coordinator's English, the machine translation, or the original text, with personal names replaced by `[name]` when masked), `category`, `severity`, `review_status`, `corroboration_count`, `payload_sha256`, `audit_seq`. No device id, no reviewer, no audio and no original-language transcript.

JSON:

```json
{
  "exported_at": "2026-12-05T10:00:00.000Z",
  "names_masked": true,
  "note": "Reviewed reports from a prototype run on synthetic data. …",
  "checkpoint": { "checkpoint": { "seq": 412, "head_hash": "…", "issued_at": "…" }, "server_key_id": "…", "signature": "…" },
  "reports": [{ "report_id": "…", "text_en": "Chief [name] and a group of men near the entrance told voters to go home.", "review_status": "corrected", "…": "…" }]
}
```

CSV: the same columns, then seven more on each row so a spreadsheet keeps them together: `names_masked`, `exported_at`, `checkpoint_seq`, `checkpoint_head_hash`, `checkpoint_issued_at`, `checkpoint_server_key_id`, `checkpoint_signature`. A cell that starts with `=`, `+`, `-`, `@`, a tab or a return gets a leading apostrophe, so a spreadsheet does not run report text as a formula. `checkpoint` is null until the server has signed one.

A reader checks a row with `GET /v1/audit/entries?from=<audit_seq>&to=<checkpoint seq>`: the entry holds `payload_sha256`, and the chain leads to the signed head.

### `POST /v1/devices`

Enrols a phone. Observer route, no session: the invite code is the credential. JSON body:

```json
{
  "invite_code": "GRFH8PD1NA85DF6P66P83BDVG07Z0GQC",
  "public_key": "<the device public key, SPKI DER, base64url: 122 characters>"
}
```

The key must be ECDSA P-256. The server spends the invite and stores the device in one transaction. The device id is the hex SHA-256 of the SPKI bytes. The server stores the key and the time, and nothing about the phone or its holder.

Response `201`

```json
{ "device": { "device_id": "5f2c…b7d9", "enrolled_at": "2026-12-03T07:42:10.120Z" } }
```

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `invalid_request` | A field is missing, unknown or malformed, or the key is not P-256 |
| 403 | `invite_invalid` | One answer for a used, an expired and an unknown code |
| 429 | `rate_limited` | Too many enrolment attempts this minute |

### `POST /v1/session`

Coordinator sign-in. JSON body `{"username": "admin-01", "password": "…"}`. Needs an `Origin` header that names a front end.

Response `200`, with the session cookie:

```json
{ "coordinator": { "username": "admin-01", "role": "admin" }, "csrf_token": "…" }
```

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `invalid_request` | The body failed validation |
| 401 | `invalid_credentials` | One answer for an unknown username and a wrong password |
| 403 | `bad_origin` | The request did not come from a front end |
| 429 | `too_many_attempts` | The username is locked for a while, or the API-wide cap is reached |

No account ships with the repo. `npm run coordinator:create -- <username> [admin|coordinator]` creates one or resets its password.

### `GET /v1/session`

The signed-in coordinator and the CSRF token, in the same shape. `401 not_signed_in` without a live session.

### `DELETE /v1/session`

Sign-out. Destroys the session on the server and clears the cookie. Needs `Origin` and `X-CSRF-Token`. Response `204`.

### `POST /v1/invites`

Admin only. Needs `Origin` and `X-CSRF-Token`. JSON body `{"count": 5}`, 1 to 50. Each code holds 160 random bits as 32 characters. The response is the one place a code appears: the database keeps its SHA-256.

Response `201`

```json
{ "invites": [{ "code": "GRFH8PD1NA85DF6P66P83BDVG07Z0GQC", "expires_at": "2026-12-04T07:30:00.000Z" }] }
```

The dashboard turns a code into the link `<observer app>/join#<code>`. The code rides in the URL fragment, which browsers send to no server.

### `GET /v1/devices`

Admin only. Each enrolled device, newest first.

```json
{
  "devices": [
    {
      "device_id": "5f2c…b7d9",
      "enrolled_at": "2026-12-03T07:42:10.120Z",
      "revoked_at": null,
      "revoked_by": null,
      "report_count": 4,
      "last_report_at": "2026-12-03T10:42:00.000Z"
    }
  ],
  "invite_ttl_hours": 24
}
```

`invite_ttl_hours` is the server's `INVITE_TTL_HOURS`: how long a new invite lasts. The dashboard shows it beside the invite form.

### `POST /v1/devices/:id/revoke`

Admin only. Needs `Origin` and `X-CSRF-Token`. Marks the device revoked and returns it in the shape above. A revoked device files nothing new. Its earlier reports stay. A second revoke keeps the first record. `404` for an unknown id.

Dashboard routes share these errors: `401 not_signed_in`, `403 admin_only`, `403 bad_origin`, `403 bad_csrf_token`.

### `GET /v1/keys`

No sign-in. The server's public signing keys: each key the server has signed with, so an old receipt still verifies.

```json
{
  "current": "<server_key_id of the key that signs today>",
  "keys": [
    {
      "server_key_id": "<hex SHA-256 of the public key, SPKI DER>",
      "public_key": "<SPKI DER, base64url>",
      "first_seen_at": "2026-12-02T08:20:11.004Z"
    }
  ]
}
```

### `GET /v1/checkpoint`

No sign-in. The latest signed checkpoint, or `{"checkpoint": null}` before the first one. Sent with `Cache-Control: no-store`.

```json
{
  "checkpoint": {
    "checkpoint": {
      "seq": 412,
      "head_hash": "<64 hex characters>",
      "issued_at": "2026-12-03T09:30:00.000Z"
    },
    "server_key_id": "<64 hex characters>",
    "signature": "<86 base64url characters>"
  }
}
```

The signature covers the canonical form of the inner `checkpoint` object.

### `GET /v1/checkpoints`

No sign-in. `{"checkpoints": [...]}`: up to 200 signed checkpoints in the shape above, newest first.

### `POST /v1/checkpoints`

Admin only. Needs `Origin` and `X-CSRF-Token`. Signs the head of the audit log now. `201` with `{"created": true, "checkpoint": {...}}`, or `200` with `"created": false` and the latest checkpoint when the log holds nothing new.

### `GET /v1/audit/entries`

No sign-in. Audit log entries by position, so the holder of a receipt can recompute the chain. Query: `from` and `to`, both included, at most 1,000 entries a call. `400 invalid_request` for a bad or wider range.

```json
{
  "entries": [
    {
      "seq": 412,
      "prev_hash": "<64 hex characters>",
      "entry_hash": "<64 hex characters>",
      "event_type": "report.received",
      "subject_id": "0193f1c2-7a10-7c3e-9b1a-2f4e6d8a0b1c",
      "payload": {
        "payload_sha256": "<64 hex characters>",
        "signature_sha256": "<64 hex characters>",
        "received_at": "2026-12-03T09:21:07.412Z"
      },
      "created_at": "2026-12-03T09:21:07.415Z"
    }
  ]
}
```

An entry holds ids, hashes, times and flags. It holds no report text and no polling unit, and a report's entry names no device. A device event's `subject_id` is a keyed hash of the device id. Entries written before 26 Dec 2026 hold the signature and the plain device id (`docs/ARCHITECTURE.md`, section 3.2).

The four public routes above share one cap for the whole API (`PUBLIC_READS_PER_MINUTE`, default 600): `429 rate_limited` beyond it.

### `GET /v1/integrity`

Needs a coordinator session. The last tamper check, the latest checkpoint and the newest log entries. Sent with `Cache-Control: no-store`.

```json
{
  "last": {
    "ok": false,
    "checked_at": "2026-12-03T11:02:00.000Z",
    "duration_ms": 41,
    "chain": { "ok": true, "entries": 415, "broken_seq": null, "reason": null },
    "checkpoints": { "ok": true, "checked": 27, "bad_seq": null },
    "reports": {
      "ok": false,
      "checked": 87,
      "failed": 1,
      "failures": [
        {
          "kind": "report",
          "report_id": "0193f1c2-7a10-7c3e-9b1a-2f4e6d8a0b1c",
          "audit_seq": 412,
          "test": "column_changed",
          "field": "pu_id",
          "signed": "SIM-00317",
          "stored": "SIM-00388"
        }
      ]
    }
  },
  "check_interval_minutes": 15,
  "checkpoint_interval_minutes": 15,
  "checkpoint": {},
  "checkpoint_count": 27,
  "recent_entries": []
}
```

`last` is null until the first check has run. `failures` lists the first 50 findings. `test` is one of the codes in `packages/shared/src/integrity.ts`. For the text column, `signed` and `stored` hold fingerprints, never the text.

### `POST /v1/integrity/check`

Needs a coordinator session, `Origin` and `X-CSRF-Token`. Runs the tamper check now and answers in the shape of `GET /v1/integrity`.

## Internal: the AI service

Not part of the public API. The model service (`services/ai`) listens on the internal network only: Docker Compose publishes no host port for it, and in development it binds to `127.0.0.1:8000`. Only the API's job worker calls it. It holds no database connection and stores nothing.

### `POST /v1/process`

`multipart/form-data` with these fields:

| Field | Required | What |
| --- | --- | --- |
| `audio` | one of the two | A recording, WebM or MP4, 5 MB and 120 seconds at most |
| `text` | one of the two | A typed report, 2,000 characters at most |
| `language_hint` | no | `ha`, `yo`, `ig`, `pcm` or `en`. Trusted when present. With no hint the service detects the language (see the limit below). |

Stages: decode with `ffmpeg` to 16 kHz mono, pick the language, transcribe, translate to English, triage. A typed report skips the first three.

Response `200`

```json
{
  "transcript": { "text": "…", "language": "ha", "model_id": "…", "model_version": "…" },
  "translation_en": { "text": "…", "model_id": "…", "model_version": "…" },
  "triage": {
    "category": "logistics_delay",
    "severity": 2,
    "confidence": 0.71,
    "reason": "Reads like logistics delay: Materials or officials arrived late, or materials were missing or incomplete.",
    "abstained": false,
    "model_id": "…",
    "model_version": "…"
  },
  "timings_ms": { "decode": 91, "transcribe": 1264, "translate": 310, "triage": 3 }
}
```

- `transcript` is null for typed text. A silent clip gives a transcript with empty text.
- `translation_en` is null when the language passes through (English, Pidgin). It is also null when the service withholds a translation that failed its checks (it looped, ran far longer than its source, invented numbers or left 40% or more of the words untranslated), and when the translator handed the source back unchanged.
- `triage` abstains with confidence 0 if the transcript or the translation fails its checks. Its `reason` then names the stage: "The transcript failed its checks and may be wrong. A coordinator must listen to the recording." or "The translation failed its checks and may be wrong. A coordinator must read the original text."
- The service reads a clip sent with no `language_hint` in the language Whisper detects among Hausa, Yorùbá and English. Detection is weak on natural speech. Send the hint.
- `triage.category` is an id from `packages/shared/data/categories.json` or null. `severity` is 0 to 4 or null. Confidence under `TRIAGE_CONFIDENCE_THRESHOLD` (default 0.6) sets `abstained: true` and clears both.
- The service writes `triage.reason` from the category's own description. No model writes it, so it repeats no word of the report.

| Status | `error.code` | When |
| --- | --- | --- |
| 413 | `audio_too_large` | Empty file, or more than 5 MB |
| 422 | `invalid_request` | Neither audio nor text, or both |
| 422 | `invalid_language`, `invalid_text` | Unknown language code; empty or over-long text |
| 422 | `audio_too_long` | More than 120 seconds |
| 422 | `audio_undecodable` | `ffmpeg` could not read the file |
| 500 | `internal_error` | A model failed. The body names no cause. |

The API retries a 5xx, a timeout and an unreachable service. It does not retry a 4xx.

Limits:

- One report at a time. The health route waits while a report runs.
- Language detection uses Whisper, which knows Hausa, Yorùbá and English. A clip in Igbo or Pidgin with no hint lands on one of those three. The observer app always sends the language the observer chose.
- The service logs timings and model ids. It logs no report text and no client address.

### `GET /v1/health` (AI service)

```json
{ "status": "ok", "version": "0.1.0", "models": [{ "stage": "speech", "model_id": "…", "model_version": "…" }] }
```

`models` lists each model in memory with its pinned version. The route answers only after every model has loaded.

## Privacy notes

- The API stores no observer name, phone number, email, IP address, user agent or coordinates, and reads no client address.
- A device row holds a public key, the enrolment time and, once revoked, the time and the admin. It holds no link to the invite that enrolled it.
- A coordinator row holds a username, a password hash and a role. The session table holds a hash of the session id.
- Logs hold one line per request: method, route pattern, status and duration. No report text, no report id, no audio path, no address.
- Audio sits in `AUDIO_DIR`, outside any web root, named by its hash. It goes `AUDIO_RETENTION_HOURS` (default 24) after the first review; the deletion clears the path, keeps the hash and writes an `audio.deleted` entry.
- An export carries no device id and no reviewer, and masks personal names unless an admin asks otherwise. Masking misses names that follow no title.
- A phone reads the status of its own reports only, and never their text.
- No endpoint deletes a report, and the API's database role cannot.
- Audit entries, checkpoints and server keys are public. They hold ids, hashes and times. The time each report arrived is therefore visible to anyone who can reach the API; nothing in an entry says where the report came from or which device sent it.

## Demo data

`npm run demo:seed` (the `demo` step in Docker Compose) uses these same endpoints: it signs in as the admin `demo-admin`, mints an invite, enrols a throwaway device key and files seven signed, typed reports taken from the organisers' synthetic starter pack. No endpoint skips a check for it.

## Changelog

| Version | Date | Change |
| --- | --- | --- |
| 0.1.0 | 30 Nov 2026 | Health, polling units, report upload with the duplicate rule, development-only report list and audio stream |
| 0.1.0 | 1 Dec 2026 | The report list carries `ai` (job state and suggestions). Internal AI service documented: `POST /v1/process`, `GET /v1/health` |
| 0.1.0 | 1 Dec 2026 | Prompt 04. Breaking: `POST /v1/reports` needs a `signature` part and a non-null `device_id`; the report list and the audio stream need a coordinator session; `DEV_OPEN_DASHBOARD` and `403 dashboard_closed` are gone. New: `POST /v1/devices`, `POST`, `GET` and `DELETE /v1/session`, `POST /v1/invites`, `GET /v1/devices`, `POST /v1/devices/:id/revoke` |
| 0.1.0 | 2 Dec 2026 | Prompt 05. `POST /v1/reports` also returns `receipt` and `signature`. New, no sign-in: `GET /v1/keys`, `GET /v1/checkpoint`, `GET /v1/checkpoints`, `GET /v1/audit/entries`. New, dashboard: `POST /v1/checkpoints` (admin), `GET /v1/integrity`, `POST /v1/integrity/check` |
| 0.1.0 | 2 Dec 2026 | Prompt 06. Breaking: `GET /v1/reports` is the ranked queue (`view` and filters; new fields `language`, `audio_deleted`, `review`, `category`, `severity`, `linked_count`, `rank_reason`; `status` gains the review states); the old order, newest first, is gone. New, dashboard: `GET /v1/reports/:id`, `POST /v1/reports/:id/reviews`, `POST /v1/exports`. New, phone: `GET /v1/reports/status` with a signed request |
| 0.1.0 | 2 Dec 2026 | Prompt 08. No endpoint changed. New setting `API_HOST` (the interface the API binds to; 127.0.0.1 by default). In Docker Compose, nginx adds limits per client address and answers `429 rate_limited` itself |
| 0.1.0 | 18 Dec 2026 | Prompt 11. `GET /v1/devices` also returns `invite_ttl_hours`. `rank_reason` for a report with no suggested severity now reads "No severity yet: a person should look soon". nginx clears `X-Forwarded-For`, `X-Real-IP` and `Forwarded` before a request reaches the API |
