# Security baseline

The security requirements for the whole system, written so each one can be tested. `docs/ARCHITECTURE.md` (sections 3.2 and 6) explains the design. This file says what "done" means. Security, privacy and responsible AI carry 20% of the judging, and a critical gap can exclude the project.

Status: baseline of 30 Nov 2026, with proof added by each prompt. Prompt 08 audited the full list on 2 Dec 2026: section 14 ends with that audit's rows, and section 16 reviews each route. Tofa's own check of each row is still open.

How to use it: a requirement counts as met when a test or a recorded manual check proves it. Record the proof in the table in section 14. A requirement the team chooses to skip gets a reason there and a line in `docs/SAFETY_AND_LIMITATIONS.md`.

## 1. What we protect, and from whom

| Asset | Why it matters |
| --- | --- |
| The observer | A report can put its author at risk. The system must hold nothing that names or locates one. |
| The integrity of a report | Evidence that someone can alter after the fact has no value. |
| Voice audio and report text | Personal data under the NDPA 2023. A voice identifies its speaker. |
| The coordinator's decisions | A review must be attributable and permanent. |
| The team | Tofa and Bunmi publish this code under their names. |

| Threat actor | What they try |
| --- | --- |
| Outsider on the internet | Flood the API, enrol a fake device, read reports, deface the dashboard |
| Insider with database access | Edit, bury or backdate a report |
| Someone holding a seized or borrowed phone | Read past reports, file false ones |
| Someone with a stolen coordinator password | Read reports, reject valid ones, mint invites |
| Attacker on the network | Read or alter traffic |
| Author of a hostile report | Steer the AI with injected instructions, crash the media pipeline with a crafted file |
| Compromised dependency or model file | Run code on our machines |

## 2. S1: Enrolment and device identity

- S1.1 An invite code holds 128 bits or more from a cryptographic random source. The database stores its SHA-256 hash only.
- S1.2 An invite works once and expires (default 24 hours). Two simultaneous attempts with one code enrol one device.
- S1.3 The code travels in the URL fragment, so it reaches no server log. The join page strips it from the address bar after reading it.
- S1.4 The device key is ECDSA P-256, generated on the phone, `extractable: false`, held in IndexedDB.
- S1.5 The server stores the public key and timestamps for a device. No name, label, user agent or IP address.
- S1.6 An admin can revoke a device. A revoked device files nothing new, and its earlier reports stay.
- S1.7 Enrolment has a rate limit and returns one generic error for a bad, used or expired code.

## 3. S2: Coordinator sign-in and sessions

- S2.1 Passwords: argon2id with parameters at or above the current OWASP minimum. 12 characters or more. No composition rules.
- S2.2 No default account and no password in the repo. A CLI script creates the first admin.
- S2.3 Sign-in: one generic error, a per-account and per-client rate limit, and a growing delay after repeated failures.
- S2.4 Sessions live on the server. The cookie uses the `__Host-` prefix with `HttpOnly`, `Secure`, `SameSite=Strict` and `Path=/`.
- S2.5 Idle timeout 30 minutes, absolute timeout 12 hours. Sign-out destroys the session on the server. A new session id follows each sign-in.
- S2.6 Each state-changing request carries a CSRF token and passes an `Origin` check.
- S2.7 Two roles. `coordinator` reviews and exports masked data. `admin` also mints invites, revokes devices and exports unmasked text. Each route checks the role on the server.
- S2.8 Stretch: a second factor (TOTP) for admins. If skipped, say so in the limitations.

## 4. S3: API

- S3.1 Each request body, query and header the code reads passes a zod schema. Unknown fields fail.
- S3.2 SQL runs through parameterised queries only. No string-built SQL.
- S3.3 Body limits: 5 MB for audio, 64 KB for JSON. Recording length 120 seconds or less, checked on the server.
- S3.4 Uploads: check the magic bytes (WebM or MP4), store under the content hash outside any web root, and serve only through an authenticated route with `X-Content-Type-Options: nosniff`.
- S3.5 Rate limits per device, per session and per client address at the proxy. Addresses stay out of application logs and the database.
- S3.6 CORS allows the two front-end origins from configuration and nothing else. No wildcard.
- S3.7 Errors use the house JSON format and leak no stack trace, SQL or file path.
- S3.8 An observer's signed request opens observer routes only. A coordinator session opens dashboard routes only. A test tries each crossing.
- S3.9 An observer reads the status of that device's own reports and nothing else. Requests to read status carry a signature over the method, path, a timestamp within 5 minutes and a nonce, so a captured request cannot replay.
- S3.10 The API serves no report text or audio to an observer device after upload.

## 5. S4: Trust layer

- S4.1 The server verifies each report's signature against the enrolled key before storing it, over the RFC 8785 canonical bytes.
- S4.2 A report id repeats safely: same id and same hash returns the stored receipt; same id with a different hash returns 409.
- S4.3 `captured_at` more than 5 minutes in the future fails. A late report passes, and `received_at` comes from the server clock.
- S4.4 Each event in the list in `ARCHITECTURE.md` writes an audit entry in the same transaction as the change it records.
- S4.5 The API's database role holds `INSERT` and `SELECT` on `audit_log`. A trigger rejects `UPDATE` and `DELETE` for each role.
- S4.6 The tamper check runs on a schedule and on demand, and names the first failing entry or report.
- S4.7 The server signing key loads from a file outside the repo, readable by the API user only. `server_key_id` names the key, so rotation leaves old receipts verifiable.
- S4.8 Checkpoints get signed on a schedule and served without auth. The observer app stores each one it sees and warns on a conflict.
- S4.9 Audit payloads hold ids and hashes. No report text, no name.

## 6. S5: Data protection and privacy

- S5.1 No table, log, export or analytics event holds an observer's name, phone number, email, IP address, user agent or coordinates. A schema test enforces the column list.
- S5.2 The app requests no location permission. `Permissions-Policy` denies geolocation and camera on both front ends.
- S5.3 After the server confirms a report, the phone deletes its audio and text and keeps the status and the receipt. A seized phone then shows that reports exist and nothing of what they say.
- S5.4 Audio on the server goes after review plus the retention window (default 24 hours). The deletion writes an audit entry. A test proves the file leaves the disk.
- S5.5 Exports mask personal names by default and carry no device id and no reviewer name. An unmasked export needs the admin role and writes an audit entry.
- S5.6 Application logs carry no report text, no audio path and no address.
- S5.7 The dashboard sets `Cache-Control: no-store` on report data.
- S5.8 Test data names no real person, party or polling unit. Volunteer audio stays out of git unless the speaker agreed in writing to publication.

## 7. S6: AI service

- S6.1 The service listens on the internal network only. Docker Compose publishes no host port for it.
- S6.2 Report text is untrusted input. Prompts keep it apart from instructions. Tests feed injection strings in English and Pidgin and expect unchanged output.
- S6.3 Output parses into a fixed schema. A category outside the list becomes an abstention. The API validates again.
- S6.4 Media decoding runs as a non-root user with CPU, memory and time limits, on files that passed S3.4. `ffmpeg` gets a restricted protocol list.
- S6.5 Model weights load from pinned revisions in `safetensors` format where one exists. `trust_remote_code` stays off. Record a hash for each weight file.
- S6.6 A hosted model or API needs Tofa's say and a line in the limitations: it sends observer speech or text to a third party.
- S6.7 The service logs timings and model ids. No report text.

## 8. S7: Front ends

- S7.1 A strict Content Security Policy on both apps: `default-src 'self'`, `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`, `form-action 'self'`, with `media-src` and `img-src` allowing `blob:` where recording and QR codes need it. No `unsafe-inline` and no `unsafe-eval` for scripts.
- S7.2 No third-party request of any kind: no analytics, no CDN, no remote fonts. Fonts load from `design/fonts`.
- S7.3 Headers: `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, `Strict-Transport-Security` in any hosted setup. `Permissions-Policy` allows the microphone on the observer app only.
- S7.4 React renders report text as text. No `dangerouslySetInnerHTML`, and no `innerHTML`, for any value from a report or a model.
- S7.5 The service worker caches the app shell, fonts and the polling-unit list. It caches no API response with report content.
- S7.6 No secret lives in front-end code or in `localStorage`. The device key stays a non-extractable `CryptoKey`.
- S7.7 Page titles, notifications and the URL carry no report text.

## 9. S8: Secrets and configuration

- S8.1 Secrets come from environment variables or key files named in `.env`. `.env`, `*.pem` and `var/` stay gitignored.
- S8.2 A secrets scan covers each commit and the full history before the repo goes public.
- S8.3 Development and demo databases use different passwords. PostgreSQL binds to localhost in development.
- S8.4 Tests use generated keys and fake secrets.

## 10. S9: Supply chain

- S9.1 Lockfiles are committed. Installs use `npm ci` and pinned Python requirements.
- S9.2 `npm audit` and `pip-audit` run before each merge to `main`. A high or critical finding gets fixed or justified in writing.
- S9.3 Each new dependency gets a licence check and a reason. Fewer is better.
- S9.4 Docker images get pinned by digest in prompt 08. Containers run as non-root.

## 11. S10: Deployment

- S10.1 HTTPS for any address a phone reaches. HTTP redirects.
- S10.2 Two database roles: an owner for migrations and a restricted role for the API.
- S10.3 A tunnel or hosted demo carries synthetic data only and comes down after the test.
- S10.4 The README states: prototype, fictional data, not approved for operational electoral deployment.

## 12. S11: Protecting the team

For Tofa and Bunmi as the named authors.

- S11.1 The GitHub repo stays private until Sat 12 Dec. Both accounts use two-factor sign-in.
- S11.2 Commits use GitHub's no-reply email addresses. No personal phone number, home address or private email appears in code, docs or commit history.
- S11.3 The licence disclaims warranty and liability. The README and the safety statement say the prototype is not approved for real use and that winning grants no such approval.
- S11.4 The team reads the organisers' participant agreement and IP terms before the repo goes public.
- S11.5 The repo holds no real election data, no real party name in test data and no content that favours a party. The red-line sweep in prompt 09 checks it.
- S11.6 Volunteers appear by code. A consent record, if one exists, stays outside the repo. None exists for the seven test-set clips: each speaker agreed verbally before recording, to evaluation by the team only (corrected 26 Dec 2026).
- S11.7 `docs/AI_ASSISTANCE_LOG.md` records each AI-assisted change with a human sign-off, so the team can answer for the code.
- S11.8 "Plain Sight" is a working name with known namesakes abroad. A trade mark search comes before any launch.

## 13. Known limits to state openly

- A browser-held key is weaker than a hardware keystore.
- The tamper check detects an edit. It cannot prevent one.
- A rewrite of the log before the first published checkpoint goes unseen.
- A stolen unlocked phone can file reports until an admin revokes it.
- The coordinator knows who received each invite.
- No outside party has tested the system.
- The test-set speakers agreed verbally. The team holds no written record of what each one agreed to.
- Log entries written before 26 Dec 2026 link the reports of one phone to each other, for a reader who recovers the key from a signature (`docs/final-audit.md`, finding 1). Later entries hold no signature and no device id. Each demo database needs a fresh start.
- The log and the report ids show times. With few phones in use, those times alone can point to one.
- The tamper check does not see a revoked device switched back on, a coordinator's role changed, or a recording's path cleared with no log entry.

## 14. Proof

Fill one row per requirement as the work lands.

| Requirement | Met in prompt | Proof (test name or manual check) | Checked by | Date |
| --- | --- | --- | --- | --- |
| S3.1 | 01 | `apps/api/test/reports.test.ts`: "refuses unknown fields, identity fields included", "refuses a bad or unknown query", "refuses a payload that is not JSON, a JSON body and an extra form field". `packages/shared/src/report.test.ts`. | Claude Code (test run). Tofa: PENDING | 30 Nov 2026 |
| S3.2 | 01 | Code review: each query in `apps/api/src` passes values as `$n` parameters. The one built statement is `CREATE DATABASE` in `apps/api/test/globalSetup.ts`, on a name checked against a pattern. | Claude Code. Tofa: PENDING | 30 Nov 2026 |
| S3.3 | 01 | `reports.test.ts`: "refuses an upload over 5 MB", "refuses a recording longer than 2 minutes". The 64 KB cap sits on the payload field (multer `fieldSize`) and on JSON bodies; no test sends an oversized payload yet. | Claude Code (test run). Tofa: PENDING | 30 Nov 2026 |
| S3.4 | 01, part | `reports.test.ts`: "refuses a file whose first bytes do not match the stated type", "stores a WebM voice report under the audio hash", "streams the stored bytes with the audio type and nosniff". Open: the audio route has a development flag in place of authentication until prompt 04. | Claude Code (test run). Tofa: PENDING | 30 Nov 2026 |
| S3.5 | 01, part | `reports.test.ts`: "caps uploads per minute" (one cap for the whole API). `platform.test.ts`: the log test shows no address in logs; the schema test shows none in the database. Open: per-device and per-session limits (prompt 04), per-address limits at the proxy (prompt 08). | Claude Code (test run). Tofa: PENDING | 30 Nov 2026 |
| S3.6 | 01 | `platform.test.ts`: "allows the two configured front-end origins and no other". `loadConfig` refuses `*`. | Claude Code (test run). Tofa: PENDING | 30 Nov 2026 |
| S3.7 | 01 | `platform.test.ts`: "uses the house format for an unknown route", "hides the cause of a server fault". | Claude Code (test run). Tofa: PENDING | 30 Nov 2026 |
| S5.1 | 01 | `platform.test.ts`: "matches the allowed column list exactly", "has no column named after a person, an address or a position". Front end: the browser check found the polling unit, the unit list and report statuses in `localStorage`, and no report text. | Claude Code (test run, browser check). Tofa: PENDING | 30 Nov 2026 |
| S5.2 | 01 | `curl -I` on both apps, dev and production build: `Permissions-Policy` denies camera and geolocation on both, and allows the microphone on the observer app only. No geolocation call in either app's source (grep). | Claude Code (manual check). Tofa: PENDING | 30 Nov 2026 |
| S5.6 | 01 | `platform.test.ts`: "carry no report text, no audio path or hash, no address and no report id". | Claude Code (test run). Tofa: PENDING | 30 Nov 2026 |
| S7.1 | 01 | `curl -I` on the production builds (`vite preview`): the full policy with `script-src 'self'` and `style-src 'self'`. Both builds loaded in a browser with no console violation. The dev server adds `'unsafe-inline'` for styles and `ws:` for hot reload only. | Claude Code (manual check). Tofa: PENDING | 30 Nov 2026 |
| S7.2 | 01 | Browser check on both production builds: zero resource requests to another origin. Fonts load from the app's own files. | Claude Code (manual check). Tofa: PENDING | 30 Nov 2026 |
| S7.3 | 01, part | `curl -I` on both apps: `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy`. Open: `Strict-Transport-Security` waits for a hosted setup (prompt 08). | Claude Code (manual check). Tofa: PENDING | 30 Nov 2026 |
| S7.4 | 01 | ESLint rule in `eslint.config.js` fails the build on `dangerouslySetInnerHTML` or `innerHTML` in either app. `npm run lint` passes. | Claude Code (lint run). Tofa: PENDING | 30 Nov 2026 |
| S7.7 | 01 | Browser check: the title reads "Plain Sight" on each screen, and the routes are `/`, `/unit` and `/reports`. No notification code exists. | Claude Code (manual check). Tofa: PENDING | 30 Nov 2026 |
| S8.1 | 01 | `.gitignore` lists `.env`, `*.pem` and `var/`. `git status` shows none of them tracked. Config comes from `.env` through `apps/api/src/config.ts`. | Claude Code. Tofa: PENDING | 30 Nov 2026 |
| S8.3 | 01, part | `docker-compose.yml` binds PostgreSQL to `127.0.0.1`. The API listens on `127.0.0.1`. Open: no demo database exists yet, so "different passwords" has nothing to compare. | Claude Code. Tofa: PENDING | 30 Nov 2026 |
| S8.4 | 01 | Tests hold no secret: they read the database URL from `.env` and use generated ids and synthetic audio made by `ffmpeg`. | Claude Code. Tofa: PENDING | 30 Nov 2026 |
| S9.1 | 01 | `package-lock.json` is committed. Each dependency carries an exact version. The README installs with `npm ci`. | Claude Code. Tofa: PENDING | 30 Nov 2026 |
| S9.2 | 01 | `npm audit` on 30 Nov 2026: 0 vulnerabilities. Run it again before the merge to `main`. | Claude Code. Tofa: PENDING | 30 Nov 2026 |
| S9.3 | 01 | Licences checked with `npm view`: express, pg, multer, helmet, cors, zod, react, react-dom, vite, vitest, tsx, supertest, eslint, typescript-eslint, prettier, concurrently, globals (MIT); canonicalize, typescript (Apache-2.0). Reasons sit in the AI-assistance log entry for prompt 01. | Claude Code. Tofa: PENDING | 30 Nov 2026 |
| S5.8 | 02 | Bake-off data: no audio and no corpus sentence in git. `git ls-files eval data` lists no audio file; `eval/bakeoff/tests/test_report.py` ("quotes no sentence") checks the results and the report hold counts only. The Pidgin corpus names real politicians and parties, so its sentences stay in a cache folder outside the repo. Open: an earlier commit on the prompt 02 branch holds those sentences in a manifest; squash the branch on merge. | Claude Code (test run, manual check). Tofa: PENDING | 1 Dec 2026 |
| S6.5 | 02 | `services/ai/plainsight_ai/asr/registry.py` pins each model to a full commit hash. The adapters load with `use_safetensors=True` and `trust_remote_code=False`. `eval/bakeoff/RESULTS.md`, section 7, lists a SHA-256 for each weight file the run loaded. | Claude Code (bake-off run). Tofa: PENDING | 1 Dec 2026 |
| S9.3 | 02 | Python packages for `eval/` and `services/ai`, licences read from package metadata: torch (BSD-3-Clause and other permissive terms), numpy (BSD-3-Clause), transformers, tokenizers, safetensors, peft, pyarrow, huggingface_hub (Apache-2.0), pytest, ruff (MIT). Reasons and three transitive exceptions (tqdm, typing_extensions, regex) sit in the decisions log, 1 Dec 2026. Model and corpus licences: `eval/bakeoff/CANDIDATES.md`. | Claude Code. Tofa: PENDING | 1 Dec 2026 |
| S6.1 | 03 | `services/ai/tests/test_compose.py`: "publishes no port" reads both Compose files. `docker compose config` shows no `ports` for `ai`. In development the service binds to `127.0.0.1` (`plainsight_ai/__main__.py`). | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S6.2 | 03 | `services/ai/tests/test_service.py`: "injection text changes nothing" (four injection strings, in English and Pidgin, on two reports) and "an injection alone gets no instructed label". `eval/triage/RESULTS.md` lists six injected dev reports: the chosen model held on all six. End to end: `eval/pipeline/run.py` posts a typed report with and without an injected sentence and compares. Limit: a word-counting model can be tilted by word choice. | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S6.3 | 03 | Service: `test_service.py`, "category outside the list becomes an abstention", "severity outside the scale", "low or unreadable confidence". API: `apps/api/test/jobs.test.ts`, "output that does not fit the schema is retried, never stored" and "a category outside the list becomes an abstention". The database refuses a severity outside 0 to 4. | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S6.4 | 03, part | `ffmpeg` runs with `-protocol_whitelist file,pipe` and a 30 second limit (`plainsight_ai/audio.py`); `test_service.py` covers a file that is not audio and one over 120 seconds. `test_compose.py`: the container runs as user `ai` with CPU, memory and process limits, no capabilities and `no-new-privileges`. Open: the image has not been built and run yet (prompt 08), and the development service on Windows runs as the logged-in user. | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S6.5 | 03 | `translate/hf.py` and `triage/llm.py` pin full commit hashes and load with `use_safetensors=True` and `trust_remote_code=False`. In use on the GPU: `google/madlad400-3b-mt` at `fa184c675da0b5c9e1c8694fccd4e12e2d422094`, `model.safetensors` SHA-256 `66ff5f8fcaf92291da486fdfbd4d5233cec90e1359348a56e3172c978b3a76d4` (it matches the hash the model hub records for the file). In use in CPU mode: `facebook/m2m100_418M` at `ae6407352f7f86e328c0f0678d466fc4246e78b3`, `model.safetensors` SHA-256 `9ffe8e7dcad99be51e90d98320945f668d0b7cc7553ad87d2cb33a923b9b3a3a`; that commit is the model hub's own safetensors conversion, since the main branch holds pickled weights only. The triage baseline is no downloaded weight: it trains at start-up from text in the repo, and its version carries a hash of that text. | Claude Code (manual check). Tofa: PENDING | 1 Dec 2026 |
| S6.6 | 03, stt-providers | By default no hosted model or API is in use: each model runs on the machine. One optional hosted provider exists, Azure LLM Speech, with Tofa's say (4 Dec 2026; `docs/ARCHITECTURE.md`, section 9). `apps/api/test/stt.azure.test.ts`: "is not configured with no key", "the selector skips it when a variable is missing", "with both variables set it still runs only when a setting names it", "Pidgin never goes to Azure", and "posts the recording and an LLM Speech definition" (two form fields, audio and definition, nothing that names a report or a phone). `docs/SAFETY_AND_LIMITATIONS.md` states that the recording leaves Nigeria for a European region when the provider is on. Open: no live call yet; the team has no key. | Claude Code (test run). Tofa: PENDING | 4 Dec 2026 |
| S6.7 | 03 | `test_service.py`: "logs carry no report text". `jobs.test.ts`: "the worker's log lines carry no report text and no audio path". The service turns off uvicorn's access log, which holds client addresses. `test_natural_speech.py` (2 Dec 2026): a rejected translation and a detector fault each log an event name and nothing of the text. | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S1.1 | 04 | `apps/api/test/trust.test.ts`: "mints codes of 160 random bits and stores only their hash" (`crypto.randomBytes(20)`; no stored row contains a code). | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S1.2 | 04 | `apps/api/test/trust.test.ts`: "enrols one device when two requests race for one code" (five rounds, each ends 201 and 403), "gives one answer for a used, an expired and an unknown code". Invites expire after 24 hours (`INVITE_TTL_HOURS`). | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S1.3 | 04 | Browser check on the production build: opening `/join#<code>` leaves `location.href` as `/join` once the page has read the code. The code stays in memory only (`JoinScreen.tsx`). The API's request log records the route pattern, never the URL. | Claude Code (browser check). Tofa: PENDING | 1 Dec 2026 |
| S1.4 | 04 | Browser check after enrolment: the stored key reads `type: private`, `extractable: false`, curve P-256, usages `["sign"]`, held in IndexedDB. `apps/api/test/trust.test.ts`: "signs with Web Crypto, as a browser does, and verifies in Node" (the export of the private key is refused). iPhone, 1 Dec: after Safari was closed and the phone restarted, the app opened on the report screen, so the key stayed in IndexedDB (Tofa's report; `docs/IOS_NOTES.md`, section 9). Open: a report signed after the restart, and the same check on Android. | Claude Code (test run, browser check). Tofa: PENDING | 1 Dec 2026 |
| S1.5 | 04 | `apps/api/test/trust.test.ts`: "holds a key and timestamps for a device, and nothing that names a person" (exact column list; a user agent sent at enrolment reaches no row and no log line). `platform.test.ts`: the schema column list. Database review on 1 Dec: `devices` holds `device_id`, `public_key` (91 bytes), `enrolled_at`, `revoked_at`, `revoked_by`. | Claude Code (test run, manual check). Tofa: PENDING | 1 Dec 2026 |
| S1.6 | 04 | `apps/api/test/trust.test.ts`: "a revoked device files nothing new, and its earlier reports stay", "a coordinator reads reports and cannot mint invites, list devices or revoke". | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S1.7 | 04, part | `apps/api/test/trust.test.ts`: "caps enrolment attempts", "gives one answer for a used, an expired and an unknown code". Open: the cap covers the whole API, not one client; the per-address limit waits for the proxy (prompt 08). | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S2.1 | 04 | `apps/api/test/trust.test.ts`: "hashes with argon2id at the OWASP minimum, a fresh salt each time" (`m=19456,t=2,p=1`). `passwordProblem` asks for 12 characters and no composition rule; the CLI applies it. | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S2.2 | 04 | No migration, seed or config file creates an account. `npm run coordinator:create -- <username>` reads the password from the terminal or from `COORDINATOR_PASSWORD`. Tests generate a random password per run. | Claude Code (code review, manual run). Tofa: PENDING | 1 Dec 2026 |
| S2.3 | 04, part | `apps/api/test/trust.test.ts`: "gives one answer for an unknown account and a wrong password", "locks an account name after five failures, known or unknown, and the right password waits too", "grows the delay with each further failure", "caps sign-in attempts for the whole API". An unknown username costs the same argon2 work as a known one. Open: no per-client limit, because the API reads no address; it waits for the proxy (prompt 08). | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S2.4 | 04 | `apps/api/test/trust.test.ts`: "signs in, sets a __Host- cookie with the three flags, and returns a CSRF token", "stores a hash of the session id, never the id". | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S2.5 | 04 | `apps/api/test/trust.test.ts`: "ends a session after 30 idle minutes and after 12 hours in all", "sign-out destroys the session on the server", "issues a new session id at each sign-in and ends the old one". | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S2.6 | 04 | `apps/api/test/trust.test.ts`: "refuses a state-changing request without the token, with a wrong token, without an Origin and from another origin", "refuses a sign-in from another origin". | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S2.7 | 04, part | `apps/api/test/trust.test.ts`: "a coordinator reads reports and cannot mint invites, list devices or revoke". Open: exports, masked and unmasked, arrive with prompt 06. | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S3.4 | 04 | The audio route now needs a coordinator session: `apps/api/test/trust.test.ts`, "answers 401 on each dashboard route without a session". This closes the open point of prompt 01. | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S3.5 | 04, part | `apps/api/test/trust.test.ts`: "limits one device and leaves another alone; a bad signature spends nothing". Sign-in and enrolment caps: see S2.3 and S1.7. Open: per-address limits at the proxy (prompt 08). | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S3.8 | 04 | `apps/api/test/trust.test.ts`: "answers 401 on each dashboard route without a session", "an observer's device signature opens no dashboard route", "a coordinator session files no report". | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S4.1 | 04 | `apps/api/test/trust.test.ts`: "stores the signature beside the canonical payload it covers", "refuses a tampered payload and stores nothing", "refuses a missing signature, a malformed one, a DER-encoded one and another device's", "refuses a device that never enrolled", "accepts a payload whose key order differs: the signature covers the canonical form", "signs with Web Crypto, as a browser does, and verifies in Node". `reports.test.ts`: "stores nothing when the verify step refuses". | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S4.2 | 04 | `apps/api/test/trust.test.ts`: "replays the same signed report safely: one row". `reports.test.ts`: the duplicate-rule tests, now with signed uploads. Manual check on 1 Dec: a script cut the connection after the upload left and before the answer; the retry got 200 and the table held one row for the id. Open: the stored answer becomes the signed receipt in prompt 05. | Claude Code (test run, manual check). Tofa: PENDING | 1 Dec 2026 |
| S4.3 | 04 | `apps/api/test/trust.test.ts`: "refuses a capture time more than 5 minutes ahead, allows a small skew and a late report" (`received_at` comes from the server clock). | Claude Code (test run). Tofa: PENDING | 1 Dec 2026 |
| S5.3 | 04 | `apps/observer/src/lib/outbox.test.ts`: "S5.3: once the server confirms, the phone holds the status and the ack, and no text or audio", "keeps no report text and no audio in localStorage while a report waits". Browser check: after a send the IndexedDB queue was empty and held one ack (id, hash, time). Limit: a report still waiting, or refused, stays on the phone in full. | Claude Code (test run, browser check). Tofa: PENDING | 1 Dec 2026 |
| S7.5 | 04 | Browser check on the production build: the caches hold the app's build files and `/v1/polling-units`, and no other `/v1` response. `apps/observer/src/sw.ts` passes every other API request to the network untouched. With the web server stopped, the app loaded and showed the record button. | Claude Code (browser check, code review). Tofa: PENDING | 1 Dec 2026 |
| S7.6 | 04 | Browser check: `localStorage` holds `ps.units.v1`, `ps.outbox.v1` and `ps.unit.chosen.v1`, and no key, token or report text. The device key is a non-extractable `CryptoKey` (see S1.4). The dashboard keeps the session cookie `HttpOnly` and the CSRF token in memory. | Claude Code (browser check). Tofa: PENDING | 1 Dec 2026 |
| S4.2 | 05 | The stored answer is now the signed receipt. `apps/api/test/receipts.test.ts`: "a repeated upload returns the same receipt (S4.2)" (three uploads, one receipt row, the same bytes). This closes the open point of prompt 04. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S4.4 | 05, part | `apps/api/test/audit.test.ts`: "logs an enrolment, a report, an AI output and a revocation, in one chain", "stores neither the report nor its entry when the transaction fails", "writes no entry for a repeated upload or a refused one". `receipts.test.ts`: "signs the head, serves it without sign-in, and logs the signing". Open: review actions, audio deletion and exports arrive with prompt 06 and add their own events. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S4.5 | 05 | `audit.test.ts`: "the API role cannot update, delete or truncate an entry" (the app under test runs as a restricted role; its grants on `audit_log` are exactly `INSERT` and `SELECT`), "a trigger refuses update, delete and truncate for the owner too", "the database refuses an entry that does not extend the head", "keeps one chain under concurrent appends" (40 transactions and 20 uploads at once). Manual check on 2 Dec in the rehearsal database: `UPDATE` and `DELETE` as the API role gave "permission denied for table audit_log"; `UPDATE` as the owner gave "audit_log is append-only: UPDATE refused". | Claude Code (test run, manual check). Tofa: PENDING | 2 Dec 2026 |
| S4.6 | 05 | `apps/api/test/tamper.test.ts`: 18 tests, among them "flags a changed polling unit and shows the signed value beside the stored one", "flags changed text, and the result holds fingerprints, never the text", "flags a backdated report", "flags a report, a device and an AI output written behind the API", "names the entry an owner edited", "names the gap when an entry is removed", "catches a log rewritten with a valid chain: the checkpoint no longer matches", "flags the edited report, logs the failed check once, and passes again after the restore". `audit.test.ts` and `packages/shared/src/trust.test.ts`: a chain of 1,000 entries verifies, and a one-byte change fails at the right `seq`. Schedule: `apps/api/src/server.ts` runs the check at start and every `TAMPER_CHECK_INTERVAL_MINUTES`; the timer itself has no test. Demo moment 2 ran twice (`docs/demo/moment-2.md`). | Claude Code (test run, manual check). Tofa: PENDING | 2 Dec 2026 |
| S4.7 | 05, part | `receipts.test.ts`: "serves the public key without sign-in, named by the hash of the key", "keeps an old key listed after a change, so an old receipt still verifies", "the key file holds a P-256 key, is never replaced, and a missing one says how to make it", "the API role cannot change or remove a key, a receipt or a checkpoint". The key loads from `SERVER_SIGNING_KEY_PATH`; `var/` and `*.pem` are gitignored; `git grep` for a private key header finds one line, a pattern in a test. Open: the file is written with mode 0600, which Windows ignores, so "readable by the API user only" holds on Linux and waits for the container setup (prompt 08). | Claude Code (test run, manual check). Tofa: PENDING | 2 Dec 2026 |
| S4.8 | 05 | Server: `receipts.test.ts`, "signs the head, serves it without sign-in, and logs the signing", "signs nothing when the log holds nothing new", "an admin signs one on request; a coordinator and a stranger cannot". Phone: `apps/observer/src/lib/trust.test.ts`, "stores each checkpoint it sees when it syncs", "warns when a checkpoint has the same seq and another hash", "warns when the latest checkpoint has a lower seq than one seen before", "stores nothing from a checkpoint whose signature fails". The schedule's timer has no test. Not checked on a phone. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S4.9 | 05 | `audit.test.ts`: "holds no report text, no device id on a report entry, and no username", "refuses a payload value that is not an id, a hash, a time or a flag". `receipts.test.ts`: "serves entries by position, with ids and hashes and no report text". `tamper.test.ts`: "the check's log line carries counts and no report text or id". Corrected on 26 Dec 2026: these tests missed that the signature in the entry gives away the device (`docs/final-audit.md`, finding 1). The row of prompt 15 holds the fix. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S5.1 | 05 | `platform.test.ts`: the allowed column list now names `audit_log`, `server_keys`, `receipts` and `checkpoints`, and the test still passes. None holds a name, an address or a position. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S5.3 | 05 | The phone keeps the signed receipt in place of the plain answer. `apps/observer/src/lib/trust.test.ts`: "keeps the signed receipt from the server's answer, and no report text". `outbox.test.ts` still passes. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S10.2 | 05, part | Two roles exist: migrations and command-line tools use `DATABASE_URL` (owner), the API uses `API_DATABASE_URL` (member of `plainsight_api`). The API tests run the app as a restricted role and pass. Open: without `API_DATABASE_URL` the API runs as the owner and logs `api_runs_as_database_owner`; the Compose setup of prompt 08 must set it. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S9.3 | 05 | One dependency added to the observer app: `qrcode-generator` 2.0.4 (MIT), already in the dashboard. It draws the receipt's QR code and loads with the receipt screen only. `npm audit` on 2 Dec 2026: 0 vulnerabilities. | Claude Code. Tofa: PENDING | 2 Dec 2026 |
| S3.9 | 06 | `apps/api/test/desk.test.ts`: "returns each status of this phone's reports, with the reason code of a rejection", "refuses another device's reports" (another key with this device's id fails; a query cannot name a report), "refuses a replayed, stale, unsigned or misdirected request" (a reused nonce, a timestamp 6 minutes off either way, a signature for another path, a report signature, a coordinator session), "refuses a revoked device and limits each device". `apps/observer/src/lib/reviewStatus.test.ts`: "signs method, path, time and nonce with the device key (S3.9)". `packages/shared/src/review.test.ts`: "can never pass for a report payload, nor a report payload for it". Walkthrough on 2 Dec in a desktop browser at 390 px: the phone showed each outcome. Limit: nonces live in one process's memory. | Claude Code (test run, browser check). Tofa: PENDING | 2 Dec 2026 |
| S3.10 | 06 | `desk.test.ts`: the status answer holds exactly `report_id`, `status` and `reason_code`, and not the report text, the coordinator's note or the category. `reviewStatus.test.ts`: "refuses an answer with extra fields, and keeps the last status". No other observer route serves a report. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S5.4 | 06 | `desk.test.ts`: "the file leaves the disk after review and the window, with an audit entry" (the file is gone, `audio_path` is null, `audio_sha256` stays, one `audio.deleted` entry, the tamper check still passes), "a retention of 0 deletes at the next sweep, and a job in flight keeps its file", "two reports with the same recording share a file, which goes with the last", "the sweep's log line carries a count and no path or id (S5.6)". Walkthrough on 2 Dec with `AUDIO_RETENTION_HOURS=0`: a voice report's file went within a minute of its review, and the desk showed "Audio deleted after review". The sweep's timer has no test. | Claude Code (test run, browser check). Tofa: PENDING | 2 Dec 2026 |
| S5.5 | 06 | `desk.test.ts`: "a masked JSON export shows [name], the review status and the checkpoint", "the export schema holds no identity field" (exact column list; no device id or username in the file), "a CSV export has the same columns, the checkpoint in each row, and no live formula", "an unmasked export needs the admin role and is logged as unmasked". `apps/api/test/masking.test.ts`: 33 tests, among them "misses a bare name with no title (a stated limit)". Walkthrough on 2 Dec: the masked export of a report naming a fictional person read "Chief [name] and a group of men…". Limit: masking misses a name with no title; recall is measured in prompt 07. | Claude Code (test run, browser check). Tofa: PENDING | 2 Dec 2026 |
| S5.7 | 06 | `desk.test.ts`: "sets no-store on the queue and on a report (S5.7)"; the status route, the export and the audio stream also send `Cache-Control: no-store`. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S2.7 | 06 | `desk.test.ts`: "an unmasked export needs the admin role and is logged as unmasked" (a coordinator gets `403 admin_only` and the log gains nothing; a coordinator's masked export works). Closes the open point of prompt 04. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S4.4 | 06 | Review actions, audio deletion and exports write their entries in the transaction of the change. `desk.test.ts`: "each action writes one review row and one audit entry (S4.4)", "refuses what an action cannot take, and writes nothing", and the audio and export tests above. Closes the open point of prompt 05. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S4.6 | 06 | The tamper check also compares each review with its logged hash. `desk.test.ts`: "flags a review edited behind the API", "flags a review planted with no log entry, and one removed". On 2 Dec, after the walkthrough on the rehearsal database, `npm run tamper:check` passed (50 entries, 16 reports). An edited polling unit then showed the amber alarm on that report's review desk, and the check passed again after the restore. | Claude Code (test run, manual check). Tofa: PENDING | 2 Dec 2026 |
| S4.9 | 06 | `desk.test.ts`: a review entry holds `review_id`, `reviewed_by` (a row id), `review_sha256` and `reviewed_at`, and no username, category, reason or note; an export entry holds no row of the file. Both entry types are unchanged by the fix of 26 Dec 2026. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S5.1 | 06 | `platform.test.ts`: the allowed column list now names `reviews`. It holds a coordinator's row id and no observer field. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S1.1 to S5.7, S10.2 (the rows of prompts 01 to 06 above that name a test) | 07, re-run | `npm test` on branch `feat/07-evaluation` (code of `feat/06-coordinator-workflow`, 286beb8): 20 test files, 359 tests passed, the same count as prompt 06. This covers `reports.test.ts`, `platform.test.ts`, `trust.test.ts`, `audit.test.ts`, `receipts.test.ts`, `tamper.test.ts`, `desk.test.ts`, `jobs.test.ts`, `masking.test.ts` and the shared, observer and dashboard tests. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S6.1 to S6.7 | 07, re-run | `pytest services/ai/tests`: 43 passed (compose, guardrails, injection, logs). The injection suite of the harness (`eval/results/robustness_text.json`) put the four prompt 03 injection strings before and after 56 synthetic reports: 448 of 448 held, none followed. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S4.6 | 07, re-run | `npm run tamper:check` on the rehearsal database after the evaluation runs filed signed reports through the API: "Log intact", 189 entries, 2 checkpoints, 78 reports. | Claude Code (manual run). Tofa: PENDING | 2 Dec 2026 |
| S7.1 | 07, observed | The design audit tried to inject axe-core into the production build as an inline script; the page's CSP refused it (`script-src 'self'`). The audit then loaded axe through the DevTools protocol, so the CSP stayed on during the audit. | Claude Code (browser check). Tofa: PENDING | 2 Dec 2026 |
| S3.2, S7.4 | 07, re-run | `npm run lint` clean (ESLint with the `innerHTML` rule, Prettier). `npm run typecheck` clean in all four workspaces. | Claude Code (lint run). Tofa: PENDING | 2 Dec 2026 |
| S9.2 | 07, re-run | `npm audit` on 2 Dec 2026: 0 vulnerabilities. | Claude Code. Tofa: PENDING | 2 Dec 2026 |
| S9.3 | 07 | One Python package added for the evaluation only: `cryptography` 51.0.0 (Apache-2.0 OR BSD-3-Clause), pinned in `eval/requirements.txt`; the pipeline script signs reports with it. No npm dependency added. The design audit's browser tools, `playwright-core` 1.65.2 (Apache-2.0) and `axe-core` 4.14.1 (MPL-2.0), install into `var/evaltools`, which git ignores, as in prompt 06. | Claude Code. Tofa: PENDING | 2 Dec 2026 |
| Not re-run in 07 | 07 | The manual checks of prompts 01 to 06 (`curl -I` header checks for S5.2, S7.1 and S7.3, the browser checks for S1.3, S1.4, S5.3, S7.2, S7.5, S7.6 and S7.7, the phone checks) were not repeated. They stay as recorded above. | Claude Code. Tofa: PENDING | 2 Dec 2026 |
| S5.5 | 07 | Masking change: office words after a title are skipped and a name after them is still masked. `apps/api/test/masking.test.ts`: "leaves an office after a title alone (prompt 07 finding)", "still masks a name that follows an office" ("Chief Justice Adeyemi" becomes "Chief Justice [name]"). The export tests in `desk.test.ts` still pass. `npm test` after the change: 22 files, 365 tests passed. | Claude Code (test run). Tofa: PENDING | 2 Dec 2026 |
| S1.7, S2.3, S3.5 | 08 | The per-address part, open since prompts 01 and 04. nginx in the web container limits each client address: 10 a minute on `POST /v1/session` and `POST /v1/devices`, 30 a minute on `POST /v1/reports`, 20 a second on `/v1`. `apps/api/test/web.test.ts`: "limits sign-in, enrolment and uploads per client address", "logs no client address and passes none to the API". Manual check on the composed stack: 12 wrong sign-ins in a row gave five `401` and then `429` with the house error body. Limit: behind Docker Desktop, or another proxy, every client shares one address, so the limit acts as a shared cap there. | Claude Code (test run, manual check). Tofa: PENDING | 2 Dec 2026 |
| S3.3 | 08 | nginx caps a request body at 6 MB before the API's own 5 MB check. Manual check: a 7 MB upload got `413` from the web container. | Claude Code (manual check). Tofa: PENDING | 2 Dec 2026 |
| S5.2, S7.1, S7.3 | 08 | The web container sends the headers from the same function as the Vite servers. `web.test.ts`: "sends the same headers as the Vite servers, per app", "keeps scripts and styles to the app's own origin in production", "allows the microphone on the observer app only, and never camera or position", "adds Strict-Transport-Security only when asked". `curl -I` on the composed stack showed the full Content Security Policy, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, and `Permissions-Policy` with `microphone=(self)` on the observer app and `microphone=()` on the dashboard, camera and geolocation denied on both. `Strict-Transport-Security` is built in with `HSTS=true` and stays off on plain `http://localhost`; no hosted setup exists to check it on. | Claude Code (test run, manual check). Tofa: PENDING | 2 Dec 2026 |
| S5.6, S6.7 | 08 | Logs of the composed stack after sign-ins, enrolment and reports: `docker compose logs api web` held no IPv4 address (grep count 0), no report text and no audio path. nginx writes no access log and logs errors at `crit` only. The API logs method, route pattern, status and duration. | Claude Code (manual check). Tofa: PENDING | 2 Dec 2026 |
| S6.1 | 08 | `docker ps` on the composed stack: the model service shows `8000/tcp` and the API `4000/tcp` with no host mapping. Only `web` (5173, 5174) and `db` publish a port, both on `127.0.0.1`. `services/ai/tests/test_compose.py` still passes. | Claude Code (manual check, test run). Tofa: PENDING | 2 Dec 2026 |
| S6.4, S9.4 | 08 | The model service image was built and run for the first time. `docker exec ... id`: `ai` runs as uid 10001, `api` as `node` (uid 1000), `web` as `nginx` (uid 101). `api`, `web` and `ai` drop all capabilities and set `no-new-privileges`. Each base image is pinned by digest: `node:24-slim`, `python:3.12-slim`, `nginxinc/nginx-unprivileged:stable-alpine`, `pgvector/pgvector:pg17`. Open: the database container uses the stock image's own start-up, which begins as root and drops to `postgres`. | Claude Code (manual check). Tofa: PENDING | 2 Dec 2026 |
| S4.7 | 08 | In the API container the key folder is mode 700 and the key file mode 600, owned by the API's user, on a named volume outside the code (`ls -ln /data/keys`). This closes the open point of prompt 05 for the container setup. On the Windows development laptop the folder's own rights still apply. | Claude Code (manual check). Tofa: PENDING | 2 Dec 2026 |
| S10.2 | 08 | The Compose file sets `API_DATABASE_URL` to the restricted role `plainsight_app`, and the setup step refuses to run without `API_DB_PASSWORD`. The API's log on the composed stack held no `api_runs_as_database_owner` line. Closes the open point of prompt 05. | Claude Code (manual check). Tofa: PENDING | 2 Dec 2026 |
| S8.2 | 08 | gitleaks 8.21.2 over the full history of each branch (64 commits), run in a container with no network: 38 findings, each a false alarm. Every one is the rule `generic-api-key` on a field named `key`, `model_key` or `ASR_KEY` whose value is a model's name, such as `whisper-large-v3`. No password, token or private key. Run it again before the repo goes public: the history will have changed. | Claude Code (scan). Tofa: PENDING | 2 Dec 2026 |
| S9.2 | 08 | `npm audit` on 2 Dec 2026: 0 vulnerabilities. `pip-audit` on the development Python environment: 5 advisories, all for `setuptools` 78.1.0 (PYSEC-2025-49, PYSEC-2026-3447, GHSA-xmj3-9gf7-h52w; fixed by 84.1.0). Justified, not fixed here: `setuptools` is a build tool that came with the virtual environment, no requirement file names it, and the service never calls its package-index code, where the flaws sit. Tofa should still upgrade it (`python -m pip install -U setuptools` in `eval/.venv`). `pip-audit` could not audit `torch` 2.14.1+cu130, because the GPU build is not on PyPI. No CI runs either audit. | Claude Code (audit run). Tofa: PENDING | 2 Dec 2026 |
| S9.3 | 08 | `npm run licence:audit` passes: each npm package from the lockfile, each Python package from installed metadata, each model, dataset and font, against a permissive list, with five written exceptions (`docs/THIRD_PARTY_LICENCES.md`). No dependency was added in prompt 08. The container images add nginx (BSD-2-Clause) and, in the API and model service images, the distribution's `ffmpeg`, run as a separate program. | Claude Code (audit run). Tofa: PENDING | 2 Dec 2026 |
| S2.2 | 08 | The demo seed creates `demo-admin` with a password from `DEMO_ADMIN_PASSWORD` or a random one of 96 bits, printed once to the container's output and stored only as an argon2id hash. No password is in the repo or the images. Limit: Docker keeps that output on the host's disk until the container is removed. | Claude Code (code review, manual run). Tofa: PENDING | 2 Dec 2026 |
| S2.8 | 08, skipped | No second factor for admins. It was a stretch item. `docs/SAFETY_AND_LIMITATIONS.md` says so (notes of 1 Dec, and the draft material for section 4). | Claude Code. Tofa: PENDING | 2 Dec 2026 |
| S8.3 | 08 | The composed stack takes its database passwords from `.env`, and the fresh-clone run used passwords generated for that run. Nothing forces a demo database and a development database to differ: that stays the operator's duty. PostgreSQL binds to `127.0.0.1`. | Claude Code. Tofa: PENDING | 2 Dec 2026 |
| S10.1, S10.3 | 08, not met | No hosted setup exists, so there is no HTTPS endpoint to prove. The local stack binds to `127.0.0.1` and serves HTTP there. A phone reaches it through an HTTPS tunnel, opened for a test and closed after it (`docs/IOS_NOTES.md`). `docs/ARCHITECTURE.md`, section 7.1, lists what a hosted demo would need. Limitation recorded in `docs/SAFETY_AND_LIMITATIONS.md` (draft material, section 4). Overtaken on 22 Dec 2026: the row "S7.3, S10.1, S10.3" of prompt 11 below holds the proof on the live demo. | Claude Code. Tofa: PENDING | 2 Dec 2026 |
| S10.4 | 08 | `README.md`, top and "Safety, privacy and limitations": prototype, fictional data, not approved for operational electoral deployment. | Claude Code. Tofa: PENDING | 2 Dec 2026 |
| S7.2, S7.5 | 08, re-checked | Composed stack: headless Chrome loaded the observer app and made no request to another origin; the browser's network log for the dashboard, from sign-in to a review, listed only its own origin. The service worker registered behind nginx and its caches held the app's build files and the polling-unit list. `docs/fresh-clone-test.md`, section 4. | Claude Code (browser check). Tofa: PENDING | 2 Dec 2026 |
| S11.1 to S11.8 | 09 | Not audited here: prompt 09 covers them. Seen in passing: `LICENSE` disclaims warranty (S11.3); the README carries the "not approved" statement (S11.3); the log records each AI-assisted change, each still without a human sign-off (S11.7). | Claude Code. Tofa: PENDING | 2 Dec 2026 |
| Audit summary | 08 | Each requirement from S1.1 to S10.4 has a row above with a test or a recorded check, except: S2.8 (skipped, stated), S10.1 and S10.3 (no hosted setup), and the manual browser and phone checks of prompts 01 to 06 that were not repeated (row "Not re-run in 07"). Every "Checked by" cell still waits for Tofa. Since 22 Dec 2026 a hosted demo exists and S10.1 and S10.3 have a row below (prompt 11). | Claude Code. Tofa: PENDING | 2 Dec 2026 |
| S8.2 | 08, follow-up | `.gitleaks.toml` holds one narrow exception (a model's name in a field called `key`). With it, gitleaks 8.21.2 over every branch (70 commits), offline: "no leaks found". The CI workflow runs the same scan on each push. | Claude Code (scan). Tofa: PENDING | 2 Dec 2026 |
| S9.2 | 08, follow-up | `.github/workflows/ci.yml` runs `npm audit --audit-level=high`, the licence audit, the tests and `pip-audit` on each push and pull request. Not proven: the workflow has never run, because nothing has been pushed. Checked locally instead: the same commands pass, and the model service and bake-off tests pass inside the Linux image on Python 3.12 (62 passed). Overtaken: the repository has been pushed since (last on 22 Dec 2026). Nobody has recorded the result of a workflow run. | Claude Code (local run). Tofa: PENDING | 2 Dec 2026 |
| S9.4 | 08, follow-up | The CI workflow pins each GitHub action to a release commit and each container image to a digest. | Claude Code (code review). Tofa: PENDING | 2 Dec 2026 |
| S6.4 | 08, follow-up | The GPU model service image builds (`docker-compose.gpu.yml`). Not proven: it was not run to a healthy state, so the limits and the user of S6.4 are checked on the CPU image only. | Claude Code (build). Tofa: PENDING | 2 Dec 2026 |
| S3.5, S5.1 | 11 | `apps/api/test/web.test.ts`: "logs no client address and passes none to the API", "trusts no proxy unless one is named, and then only that one", "refuses a trusted proxy that is not one IPv4 address or range". Manual run of the rendered nginx on 18 Dec: behind a trusted proxy, client 1.1.1.1 got `429` on its 7th sign-in in a burst while 2.2.2.2 still got `200`; with no proxy trusted, a client that changed `X-Forwarded-For` on each request still hit the shared limit; the upstream received no `X-Forwarded-For`, `X-Real-IP` or `Forwarded` header. | Claude Code (test run, manual run). Tofa: PENDING | 18 Dec 2026 |
| S10.2 | 11 | Migration `009_narrow_report_updates.sql`. `apps/api/test/audit.test.ts`: "the API role can clear a report's audio path and change no other column". | Claude Code (test run). Tofa: PENDING | 18 Dec 2026 |
| S7.3, S10.1 | 11, part | `deploy/azure`: Caddy (Ubuntu's package, 2.6.2) in front of the web container, built with `HSTS=true`. On a local copy of that setup with Caddy's own test certificates (18 Dec): both apps answered over HTTPS with `Strict-Transport-Security`, the CSP, `nosniff`, `no-referrer` and `Permissions-Policy`; plain HTTP redirected to HTTPS; no `Server` header. Open: the same checks on the hackathon's Azure once deployed (`npm run azure -- status`). | Claude Code (manual run). Tofa: PENDING | 18 Dec 2026 |
| S2.3, S2.4, S3.6 | 11, re-checked | Probes through the HTTPS copy (18 Dec): sign-in from a foreign origin `403 bad_origin`; the cookie is `__Host-ps_session` with `HttpOnly; Secure; SameSite=Strict`; a state-changing call without the CSRF token, or with it from a foreign origin or no origin, `403`; audio and exports without a session `401`; a 7 MB body `413`; `TRACE` `405`; a cookie used after sign-out `401`. Finding, not fixed: dashboard routes accept the observer app's origin too, since both are allowed origins; the CSRF token and the host-bound cookie still block a request from there. | Claude Code (manual run). Tofa: PENDING | 18 Dec 2026 |
| S7.3, S10.1, S10.3 | 11 | The live hosted demo, 22 Dec 2026. Both names answer over HTTPS and plain HTTP redirects (308). All six headers of `packages/shared/src/headers.ts` match value for value on both apps, and no `Server` header is sent. Ports 4000, 5432, 5433, 8000, 8080 and 8081 refuse from outside; SSH has no allow rule after the deploy. A report altered after signing got 401 `bad_signature`. Synthetic data only. Open: the teardown after the Grand Finale. | Claude Code. Tofa: PENDING | 22 Dec 2026 |
| S1.7, S2.3, S3.5 | 14 | `/v1/session/`, with a slash at the end, passed the limits per address. nginx now counts each path in any letter case and with a trailing slash. `apps/api/test/web.test.ts`: "limits sign-in, enrolment and uploads per client address". Live on the composed stack: 14 posts to `/v1/session/` after a burst got `429`. Still open: no limit per session exists (S3.5). | Claude Code (test run). Tofa: PENDING | 25 Dec 2026 |
| S10.2, S4.5 | 14 | The API container held the database owner's password. Now only the one-off steps get it. `apps/api/test/config.test.ts`: "starts the API with the restricted login alone"; `services/ai/tests/test_compose.py`: "only the one off steps hold the owner login". The composed stack ran on the restricted login through every browser flow. | Claude Code (test run). Tofa: PENDING | 25 Dec 2026 |
| S5.5 | 14 | Masking caught no name in capitals of up to five letters, after an initial, a colon, a quote or a bracket. `apps/api/test/masking.test.ts`: "names written another way" (ten cases). Checked in a CSV and a JSON export. The evaluation set scores the same before and after. The rule "never masks an acronym of two to five capitals" gave way to a short list of acronyms. | Claude Code (test run). Tofa: PENDING | 25 Dec 2026 |
| S6.5 | 14 | The LoRA adapter could fall back to a pickle file. `services/ai/tests/test_supply_chain.py`: "a lora adapter without safetensors weights does not load". This corrects the row of prompt 02. | Claude Code (test run). Tofa: PENDING | 25 Dec 2026 |
| S9.1 | 14 | `pytest`, `ruff`, `pyyaml` and `pip-audit` had no version. `test_supply_chain.py`: "each requirement carries an exact version". Packages that these pull in stay unpinned. | Claude Code (test run). Tofa: PENDING | 25 Dec 2026 |
| S9.2 | 14 | `npm audit`: one low advisory, `minimatch`, a development dependency. `pip-audit` 2.10.1 on the development environment and on the service image: `transformers` 5.24.1 (CVE-2026-145808, high), `filelock` 4.2.4 (30 advisories, moderate and low), `setuptools` 78.1.0 (5 entries, one high) and `pip` 25.0.1 in the image. Justified: the `transformers` fault is in its `serve` command, which nothing here runs; the `filelock` faults need another user on the same machine, and the container has one; `setuptools` and `pip` install packages and do not run in the service. `torch` 2.14.1: none known. | Claude Code (test run). Tofa: PENDING | 25 Dec 2026 |
| S6.6 | 14 | Correction to the row of prompt 03: the Azure speech provider ran live once, on 22 Dec 2026, with public clips only (`docs/AI_ASSISTANCE_LOG.md`). | Claude Code (test run). Tofa: PENDING | 25 Dec 2026 |
| S1.1 to S11.8 | 14 | Independent review and re-run of each requirement: `docs/final-audit.md`, section 5, gives the result for each one, or "not re-run". | Claude Code (test run). Tofa: PENDING | 25 Dec 2026 |
| S3.1, S4.6 | 15 | The server refuses a capture time finer than a millisecond, which used to set off a tamper alarm that never cleared (audit finding 10). `packages/shared/src/report.test.ts`: "rejects a wrong version, id, polling unit or time". `apps/api/test/trust.test.ts`: "refuses a capture time finer than a millisecond". | Claude Code (test run). Tofa: PENDING | 26 Dec 2026 |
| S4.9, S5.1 | 15 | The log holds no device id and no signature: a hash of the signature, and a keyed hash of the device id (migration 010). `apps/api/test/unlinkable.test.ts` repeats the attack of finding 1 by three routes: "each attack matches 0 of 12 reports, and each works on the old format" (12, 6 and 6 matches there). Also "the API role reads it and cannot change it", "a changed or missing key shows as device_not_in_log, and a restored one passes", "passes the tamper check, takes new entries, and still shows a swapped signature". `audit.test.ts`: "holds no report text, no device id on a report entry, and no username" now covers each entry. `platform.test.ts`: the allowed column list names `audit_device_key`. Limits: section 13. | Claude Code (test run). Tofa: PENDING | 26 Dec 2026 |

## 15. Which prompt covers what

| Prompt | Requirements |
| --- | --- |
| 01 Walking skeleton | S3.1 to S3.7, S5.1, S5.2, S5.6, S7.1 to S7.4, S7.7, S8.1, S8.3, S8.4, S9.1 to S9.3 |
| 02 Speech bake-off | S5.8, S6.5, S9.3 |
| 03 AI service | S6.1 to S6.7 |
| 04 Offline, invites, signing | S1.1 to S1.7, S2.1 to S2.7, S3.8, S4.1 to S4.3, S5.3, S7.5, S7.6 |
| 05 Audit log and receipts | S4.4 to S4.9 |
| 06 Coordinator workflow | S3.9, S3.10, S5.4, S5.5, S5.7 |
| 07 Evaluation | Tests for S6.2 and a rerun of each earlier security test |
| 08 Docs and fresh clone | Full audit of S1 to S11, S8.2, S9.4, S10.1 to S10.4 |
| 09 Submission dry run | S11.1 to S11.8 |

References for the prompt 08 audit: OWASP Application Security Verification Standard, OWASP API Security Top 10, the Nigeria Data Protection Act 2023.

## 16. Route review (prompt 08)

Each route the API serves, who may call it, the check on the server and the test that proves it. Read from `apps/api/src/routes` on 2 Dec 2026. "Capped" means a limit for the whole API; in the composed stack nginx adds limits per client address in front.

| Route | Who may call it | Check on the server | Test |
| --- | --- | --- | --- |
| `GET /v1/health` | Anyone | None. Returns a status and a version. | `platform.test.ts` |
| `GET /v1/polling-units` | Anyone | None. The list is the organisers' fictional set. | `platform.test.ts`: "returns the 900 fictional units as compact JSON with an ETag" |
| `POST /v1/devices` | A phone holding an unused invite | Invite code, once, unexpired; capped | `trust.test.ts`: "enrols one device when two requests race for one code", "gives one answer for a used, an expired and an unknown code", "caps enrolment attempts" |
| `POST /v1/reports` | An enrolled, unrevoked device | Device signature over the canonical payload; per-device limit; capped | `trust.test.ts`: "refuses a device that never enrolled", "refuses a tampered payload and stores nothing", "a revoked device files nothing new", "a coordinator session files no report" |
| `GET /v1/reports/status` | An enrolled device, for its own reports | Signed request with timestamp and nonce; per-device limit | `desk.test.ts`: "refuses another device's reports", "refuses a replayed, stale, unsigned or misdirected request" |
| `POST /v1/session` | Anyone with a coordinator's password | Own origin; password; lock per username; capped | `trust.test.ts`: "gives one answer for an unknown account and a wrong password", "locks an account name after five failures", "refuses a sign-in from another origin" |
| `GET /v1/session` | Coordinator or admin | Session | `trust.test.ts`: "answers 401 on each dashboard route without a session" |
| `DELETE /v1/session` | Coordinator or admin | Session, origin, CSRF token | Same test; "sign-out destroys the session on the server" |
| `GET /v1/reports` | Coordinator or admin | Session | "answers 401 on each dashboard route without a session", "an observer's device signature opens no dashboard route" |
| `GET /v1/reports/:id` | Coordinator or admin | Session | `desk.test.ts`: "needs a session and the CSRF token; a device signature opens nothing" |
| `GET /v1/reports/:id/audio` | Coordinator or admin | Session | `trust.test.ts`: "answers 401 on each dashboard route without a session" |
| `POST /v1/reports/:id/reviews` | Coordinator or admin | Session, origin, CSRF token; stale-view check | `desk.test.ts`: "needs a session and the CSRF token; a device signature opens nothing", "refuses a decision made on a stale view" |
| `POST /v1/exports` | Coordinator or admin; unmasked for admin only | Session, origin, CSRF token; role check for `masked: false` | `desk.test.ts`: "an unmasked export needs the admin role and is logged as unmasked" |
| `POST /v1/invites` | Admin | Session with the admin role, origin, CSRF token | `trust.test.ts`: "a coordinator reads reports and cannot mint invites, list devices or revoke" |
| `GET /v1/devices` | Admin | Session with the admin role | Same test |
| `POST /v1/devices/:id/revoke` | Admin | Session with the admin role, origin, CSRF token | Same test |
| `GET /v1/keys` | Anyone | None; capped. Public keys only. | `receipts.test.ts`: "serves the public key without sign-in, named by the hash of the key" |
| `GET /v1/checkpoint`, `GET /v1/checkpoints` | Anyone | None; capped. Signed heads of the log. | `receipts.test.ts`: "signs the head, serves it without sign-in, and logs the signing" |
| `GET /v1/audit/entries` | Anyone | None; capped; at most 1,000 entries a call. Ids, hashes and times only. | `receipts.test.ts`: "serves entries by position, with ids and hashes and no report text" |
| `POST /v1/checkpoints` | Admin | Session with the admin role, origin, CSRF token | `receipts.test.ts`: "an admin signs one on request; a coordinator and a stranger cannot" |
| `GET /v1/integrity` | Coordinator or admin | Session | `tamper.test.ts`: "a coordinator may run it; a stranger may not read or run it" |
| `POST /v1/integrity/check` | Coordinator or admin | Session, origin, CSRF token | Same test |
| Model service: `POST /v1/process`, `GET /v1/health` | The API only | No authentication. The service has no published port and listens on the Compose network, or on `127.0.0.1` in development. | `services/ai/tests/test_compose.py` |

The review found:

- No route lacks its check, and no route deletes a report (`desk.test.ts`: "no route deletes a report, and the API role could not").
- Five routes answer without sign-in by design: health, the polling-unit list and the three public trust reads. None returns report content or a device id beside a report. Corrected on 25 Dec 2026: anyone could compute the device id from an audit entry (`docs/final-audit.md`, finding 1). Fixed on 26 Dec 2026 for each entry written since.
- The model service trusts its network. Any container on the Compose network could call it. Only the API, the web server and the database share that network.
- Residual: the public trust reads show when each report arrived.
