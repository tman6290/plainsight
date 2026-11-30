# API Reference: Plain Sight API v1

Organisers' template (`docs/05_templates/API_REFERENCE_TEMPLATE.md`, CC BY 4.0, Rise Networks), copied at commit `47ea94a`. Owner: Tofa. Final by Fri 11 Dec 2026. Status: template. Claude Code updates this file in the same commit as any endpoint change.

Base URL: `http://localhost:8000` (local demo). Auth: <none/API key/OAuth>. Format: JSON, UTF-8.

## Conventions
Errors: `{"error": {"code": "string", "message": "string"}}`. Rate limits: <n/min>. Versioning: `/v1`. Timestamps: ISO 8601 (UTC).

## Endpoints

### `POST /v1/<resource>`
Purpose: ...

Request
```json
{"text": "example input", "language": "en"}
```
Response `200`
```json
{"id": "abc123", "label": "needs_review", "confidence": 0.62, "explanation": "Reason in plain language", "human_review_required": true}
```
| Field | Type | Required | Description |
|---|---|---|---|
| text | string | yes | Input, max 2,000 chars |
| language | string | no | ISO 639-1/639-3 code |

Status codes: 200 OK | 400 invalid input | 401 unauthorised | 429 rate limited | 500 server error.

### `GET /v1/health`
Returns `{"status":"ok","version":"x.y.z"}`.

## Privacy notes
What is logged, retention, how to request deletion.

## Changelog
| Version | Date | Change |
|---|---|---|

## Notes so far (28 Nov 2026)

- Base URL in development: `http://localhost:4000`. The base URL and the example endpoint in the template text above are placeholders to replace.
- Auth: observers sign each request with a device key; coordinators use a session cookie.
- Privacy notes to write: no IP address, report text or audio path in logs; audio retention until review plus a configurable window; deletion writes an audit entry.
