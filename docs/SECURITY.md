# Security baseline

The security requirements for the whole system, written so each one can be tested. `docs/ARCHITECTURE.md` (sections 3.2 and 6) explains the design. This file says what "done" means. Security, privacy and responsible AI carry 20% of the judging, and a critical gap can exclude the project.

Status: baseline of 30 Nov 2026, before any code. Each prompt lists the requirements it must meet. Prompt 08 audits the full list.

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
- S11.6 Volunteer consent records stay outside the repo. Volunteers appear by code.
- S11.7 `docs/AI_ASSISTANCE_LOG.md` records each AI-assisted change with a human sign-off, so the team can answer for the code.
- S11.8 "Plain Sight" is a working name with known namesakes abroad. A trade mark search comes before any launch.

## 13. Known limits to state openly

- A browser-held key is weaker than a hardware keystore.
- The tamper check detects an edit. It cannot prevent one.
- A rewrite of the log before the first published checkpoint goes unseen.
- A stolen unlocked phone can file reports until an admin revokes it.
- The coordinator knows who received each invite.
- No outside party has tested the system.

## 14. Proof

Fill one row per requirement as the work lands.

| Requirement | Met in prompt | Proof (test name or manual check) | Checked by | Date |
| --- | --- | --- | --- | --- |
| S3.1 | | | | |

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
