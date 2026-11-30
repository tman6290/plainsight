# db/migrations

Numbered SQL migrations, applied in order by `npm run db:migrate`. Prompt 01 adds the runner and the first migration.

Rules:

- One change per file: `001_polling_units_and_reports.sql`, `002_jobs_and_ai_outputs.sql`.
- A migration that already ran stays as written. Fix a mistake with a new migration.
- No column for an observer's name, phone number, email, IP address or coordinates.
- `audit_log` allows `INSERT` and `SELECT` for the API role. A trigger rejects `UPDATE` and `DELETE`.
- Migrations run under an owner role. The API connects under a role with fewer rights.

Table list and purpose: `docs/ARCHITECTURE.md`, section 3.1.
