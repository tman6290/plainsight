# Prompt 01: Walking skeleton

**When:** Sat 28 to Sun 29 Nov 2026. **Branch:** `feat/01-walking-skeleton`.
**Done when:** a report recorded or typed on Tofa's iPhone shows on the dashboard. No AI yet.

## Goal

Build the thinnest slice that crosses each layer: the observer app files a report, the API stores it in PostgreSQL, the dashboard lists it and plays the audio. Later prompts add the AI service, the offline queue, signing and the audit log, so shape the code to receive them.

## Read first

`CLAUDE.md`, `docs/ARCHITECTURE.md` (sections 2 and 3), `docs/RED_LINES.md`, `docs/IOS_NOTES.md`.

## Design and security

- Design: read `design/DESIGN.md`. Copy `design/tokens.css` and `design/fonts` into the apps. Build `observer-02-polling-unit`, `observer-03-new-report`, `observer-04-check-and-send`, `observer-05-my-reports` and `observer-07-new-report-desktop`. For the dashboard, build the shell and the report rows of `dashboard-02-queue`; AI columns and filters arrive later.
- Security: `docs/SECURITY.md` S3.1 to S3.7, S5.1, S5.2, S5.6, S7.1 to S7.4, S7.7, S8.1, S8.3, S8.4, S9.1 to S9.3.

## Step 0: preflight

Check the machine before you write anything. Report versions and gaps, then wait for Tofa.

```
node -v ; npm -v ; git --version ; docker --version ; docker compose version
python --version ; nvidia-smi ; adb version ; ffmpeg -version
```

Node LTS, npm, Git and Docker Desktop are required today. Python, `nvidia-smi` and `ffmpeg` matter from prompt 02. `adb` matters only for a borrowed Android phone; Tofa tests on an iPhone. Install nothing without Tofa's say; suggest the `winget` command for each gap.

## Step 1: repository

1. The folder holds a scaffold: docs, prompts, config files and a README in each empty package folder. Keep them. Scaffold new code around them (generate into a temp folder and move, or write the files directly).
2. `git init -b main` if no repo exists. Commit the scaffold as it stands: `chore: scaffold from planning session`. Then create the branch.
3. Create no remote. Tofa creates the private GitHub repo and adds it over SSH.

## Step 2: workspace

- Root `package.json` with npm workspaces: `apps/*`, `packages/*`.
- One strict TypeScript base config. ESLint and Prettier with default rules. Vitest for tests.
- Root scripts from `CLAUDE.md`: `dev`, `test`, `lint`, `typecheck`, `db:migrate`, `db:seed`. Each must run in PowerShell.
- Pin exact versions. Check each new dependency's licence.

## Step 3: `packages/shared`

- `APP_NAME = "Plain Sight"`.
- Typed loaders for `data/categories.json` and `data/languages.json`.
- zod schema for the report payload, v1 (see `docs/ARCHITECTURE.md`, section 3.2). For this prompt `device_id` may be null and no signature exists. Prompt 04 tightens both.
- `canonicalJson(value)` following RFC 8785, and `sha256Hex(bytes)`. Use a maintained library for the canonical form and test it against vectors from the RFC. These two functions carry the trust layer later, so test them well now.
- A UUIDv7 generator for report ids.

## Step 4: database

- Extend `docker-compose.yml` only if needed. The `db` service already runs PostgreSQL 17 with pgvector.
- Numbered SQL migrations in `db/migrations`. Pick `node-pg-migrate` or a small runner of your own and say why.
- Migration 001: `polling_units` and `reports`, with the columns from section 3.1 that this prompt uses. Include `payload_canonical` and `payload_sha256` now.
- `db:seed` loads `data/starter/polling_units_synthetic.csv` (900 rows, CRLF line endings). Load `pu_id`, `zone`, `state`, `lga`, `ward`, `settlement`, `network_coverage`. Leave `registered_voters` and the other columns out: the app has no use for them.
- A second database for tests.

## Step 5: `apps/api`

Express with TypeScript on port 4000.

| Endpoint | Behaviour |
| --- | --- |
| `GET /v1/health` | `{"status":"ok","version":"..."}` |
| `GET /v1/polling-units` | The full list as compact JSON with an `ETag`. The observer app filters on the phone. |
| `POST /v1/reports` | `multipart/form-data`: a `payload` field (JSON, validated with the shared schema) and an optional `audio` file. Compute the audio SHA-256 on the server and compare it with the payload. Store the canonical payload and its hash. Same `report_id` with the same hash returns the stored report. Same id with a different hash returns 409. |
| `GET /v1/reports` | Newest first, paged. Open in development only: refuse unless `DEV_OPEN_DASHBOARD=true`. Prompt 04 adds coordinator login. |
| `GET /v1/reports/:id/audio` | Streams the audio. Same guard. |

- Audio goes to a folder outside the web root, named by its hash. Accept `audio/webm` and `audio/mp4` (Safari). Cap the upload at 5 MB.
- Helmet, a CORS allowlist from `.env`, JSON errors in the house format.
- Logging with no IP address, no report text and no audio path.
- Structure the service layer so a job can enqueue after a report lands (prompt 03) and a signature check can run before it (prompt 04).

## Step 6: `apps/observer`

React with Vite and TypeScript, mobile-first, port 5173. The dev server proxies `/v1` to the API, so the phone needs one origin.

Three screens:

1. **Polling unit.** State, then LGA, then ward, then unit, with a search box. Remember the last choice.
2. **New report.** One large record button with a timer, a stop button and playback, plus a text box for typing. Optional language choice (`ha`, `yo`, `ig`, `pcm`, `en`). Submit.
3. **My reports.** Reports filed from this phone with a status: sent or failed, with a retry button.

Details:

- Record with `MediaRecorder`: mono, about 24 kbps, 120 seconds at most. Pick the MIME type with `MediaRecorder.isTypeSupported`, WebM first and MP4 second. Safari on Tofa's iPhone records `audio/mp4`. Start recording and playback from a tap.
- Send through one `outbox` module. Today it posts at once. Prompt 04 swaps in the offline queue behind the same interface.
- Request no location permission. Add no analytics and no third-party script.
- Each string goes through a message catalogue (English only today).
- Style from `design/tokens.css` and the named screens. Fluid layouts: bottom navigation under 900 px, sidebar from 900 px. No component library unless it fits the 200 KB budget.
- No service worker yet. It arrives with prompt 04.

## Step 7: `apps/dashboard`

React with Vite and TypeScript on port 5174. One page in the `dashboard-02-queue` layout: sidebar, title, and a list of reports, newest first, with polling unit, state, captured time, input mode, typed text and an audio player. Refresh every 5 seconds.

## Step 8: test on a phone

Microphone capture needs a secure context. `http://192.168.x.x` fails. Tofa's phone is an iPhone, so `adb` cannot help.

- **iPhone (the default).** Open an HTTPS tunnel to port 5173 and add its host to Vite's `server.allowedHosts`. Tofa opens the tunnel URL in Safari. Ask him before installing a tunnel client. The tunnel exposes the dev server to the internet: synthetic data only, and close it after the test. `docs/IOS_NOTES.md`, section 2, has a private alternative with a local certificate.
- **Android, if the team borrows one.** Enable USB debugging, run `adb reverse tcp:5173 tcp:5173`, open `http://localhost:5173` in Chrome on the phone. Chrome treats `localhost` as secure.

Use `100dvh` for full-height screens, `viewport-fit=cover` with safe-area padding, and 16 px input text, so Safari neither hides the bottom navigation nor zooms on focus.

Walk Tofa through the iPhone route and wait while he tests.

## Out of scope

AI of any kind, the offline queue, service worker, signing, invites, login, the audit log, review actions, pixel-level polish.

## Acceptance checks

Run each one and paste the result.

1. `docker compose up -d db` reports a healthy database.
2. `npm run db:migrate` then `npm run db:seed` loads 900 polling units.
3. `npm test`, `npm run lint` and `npm run typecheck` pass. Tests cover: canonical JSON against RFC 8785 vectors, the payload schema, report creation, the duplicate rule (same id twice gives one row; same id with a changed payload gives 409), the audio hash mismatch.
4. On Tofa's iPhone, in Safari, through the HTTPS tunnel: pick a unit, record 10 seconds, submit. The dashboard shows the report within 5 seconds and plays the audio (an `audio/mp4` clip). Note the iOS version in the test log in `docs/IOS_NOTES.md`.
5. A typed report works the same way.
6. Schema review: no column holds an observer's name, phone number, email, IP address or coordinates.
7. `README.md` quick start matches the commands that worked.
8. Both apps match their reference screens at 390 px and 1280 px, with no horizontal scroll at 320 px. Paste a screenshot of each built screen.
9. Response headers on both apps show the Content Security Policy and the other headers from `docs/SECURITY.md` S7. The browser's network panel shows no request to another origin.

## Stop and ask

- A dependency with a licence outside MIT, Apache-2.0, BSD or ISC.
- Any wish to change the payload shape in `docs/ARCHITECTURE.md`.
- Preflight gaps.

## Finish

Add the entry to `docs/AI_ASSISTANCE_LOG.md`. Update the Commands block in `CLAUDE.md`. List what you would do next and what you left rough.
