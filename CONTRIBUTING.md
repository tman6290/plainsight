# Contributing and code style

Adapted from the organisers' template (`docs/05_templates/CONTRIBUTING_AND_CODE_STYLE.md`, CC BY 4.0, Rise Networks).

- **Branching:** `main` stays stable. One branch per task prompt: `feat/01-walking-skeleton`. Tofa reviews each diff and merges.
- **Commits:** imperative, small, one change each. `fix: reject reports from revoked devices`.
- **TypeScript:** strict mode, no `any`, ESLint and Prettier defaults. Tests with Vitest for core logic and each API route.
- **Python:** PEP 8, type hints on public functions, `ruff`. Tests with `pytest`.
- **Secrets:** environment variables or `.env` (gitignored). Commit no key, token or password.
- **Dependencies:** pin exact versions. Permissive licences only (MIT, Apache-2.0, BSD, ISC).
- **Data:** no audio and no model weight in git. No real person, party or polling unit in test data.
- **Docs:** update the README, `docs/API_REFERENCE.md` and `docs/ARCHITECTURE.md` in the same commit as the behaviour they describe.
- **Licence:** Apache-2.0 for code, CC BY 4.0 for docs and data.
- **AI assistance:** each AI-assisted task gets an entry in `docs/AI_ASSISTANCE_LOG.md` with the checks run and a human sign-off.
- **Rules:** read `docs/RED_LINES.md` before a change that touches data, identity or review decisions.
