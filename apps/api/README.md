# apps/api

The REST API and job worker.

| Arrives in | What |
| --- | --- |
| Prompt 01 | Health, polling units, report upload with duplicate rule, report list, audio stream |
| Prompt 03 | Job queue, worker, AI outputs |
| Prompt 04 | Coordinator sessions, invites, device enrolment, signature verification |
| Prompt 05 | Audit log, receipts, checkpoints, tamper check |
| Prompt 06 | Review actions, corroboration, status for observers, audio deletion, export |

Rules for this service:

- Validate each request body with a zod schema from `packages/shared`.
- A business change and its audit entry commit in one transaction.
- No route deletes a report.
- Logs carry no IP address, report text or audio path.
- Errors use `{"error": {"code": "...", "message": "..."}}`.

Stack: Node, Express, TypeScript, `pg`. Dev port 4000. Reference: `docs/API_REFERENCE.md`.
