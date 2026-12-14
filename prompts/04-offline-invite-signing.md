# Prompt 04: Offline queue, invites and device signing

**When:** Thu 3 to Fri 4 Dec 2026. **Branch:** `feat/04-offline-invite-signing`.
**Done when:** demo moment 1 passes on a real phone: airplane mode on, record a Hausa report, airplane mode off, and the translated record lands on the dashboard. Run it on Tofa's iPhone (app open in the foreground) and on Bunmi's Android phone, the device the plan names for the demo.

This prompt touches the trust layer. Write a plan first and wait for Tofa's go-ahead.

## Goal

The observer app becomes an installable, offline-first PWA. Observers join through a single-use invite. Each phone holds a signing key, and the API accepts signed reports from enrolled devices only. Coordinators log in.

## Read first

`CLAUDE.md`, `docs/ARCHITECTURE.md` (sections 3.2 and 6), `docs/RED_LINES.md`, `docs/IOS_NOTES.md` (sections 4 to 6 shape this prompt).

## Design and security

- Design: `observer-01-join`, `dashboard-01-sign-in`, `dashboard-04-invites-devices`, plus the offline and waiting states in `observer-03-new-report` and `observer-05-my-reports`. Build the error states listed in `design/DESIGN.md`, section 7.
- Security: `docs/SECURITY.md` S1.1 to S1.7, S2.1 to S2.7, S3.8, S4.1 to S4.3, S5.3, S7.5, S7.6.

## Step 1: coordinator login

- Migration: `coordinators`. Passwords hashed with argon2id.
- Server-side sessions. Cookie flags: `HttpOnly`, `Secure`, `SameSite=Strict`. CSRF protection on each state-changing route.
- Roles: `coordinator` and `admin`. A CLI script creates the first admin; no default password ships in the repo.
- Login rate limit and a generic error message.
- Remove the `DEV_OPEN_DASHBOARD` guard. Each dashboard route now needs a session.

## Step 2: invites

- Migration: `invites` (hash of the code, created-by, expiry, used-at) and `devices`.
- Dashboard screen: create N invites, each shown as a link and a QR code. The code appears once and the database keeps its hash only.
- The link opens the observer app at `/join#<code>`. The code rides in the URL fragment, which stays out of server logs.
- A used or expired code gets one clear message.

## Step 3: device key and enrolment

On the phone:

1. Generate an ECDSA P-256 key pair with Web Crypto, `extractable: false`, usage `sign`.
2. Store the `CryptoKey` objects in IndexedDB. Call `navigator.storage.persist()` and tell the observer if the browser refuses.
3. Send the public key (SPKI) and the invite code to `POST /v1/devices`.

iPhone first: before building enrolment, run the Home Screen experiment in `docs/IOS_NOTES.md`, section 5, and tell Tofa the result. A Home Screen app and a Safari tab keep separate storage, so the observer must enrol in the place they will report from.

On the server: check the invite, mark it used, store the device with `device_id = SHA-256(SPKI DER)`, all in one transaction. Store no name, no label, no user agent.

Admin action on the dashboard: revoke a device. Revocation stops new reports and leaves earlier ones in place.

## Step 4: signed reports

- The phone builds the payload v1, canonicalises it (RFC 8785), signs the bytes and uploads `payload`, `signature` and the audio.
- The server recomputes the canonical form from the parsed payload, compares bytes, verifies the signature with the device's public key (`dsaEncoding: 'ieee-p1363'`), and checks the audio hash.
- Reject: unknown device, revoked device, bad signature, payload and audio mismatch, `captured_at` more than a few minutes in the future. Accept a late `captured_at`: offline reports arrive hours after capture. Record `received_at` on the server.
- `device_id` and `signature` become required. Migrate or clear the unsigned development rows, with Tofa's say.
- Per-device rate limit.
- The same shared code canonicalises on phone and server. A cross-check test signs in a browser-like runtime and verifies in Node.

## Step 5: offline queue

- Reports and audio blobs wait in IndexedDB. The `outbox` module from prompt 01 keeps its interface.
- Send on app open, on the `online` event, after each new report, and through Background Sync where the browser has it.
- Exponential backoff with jitter. The duplicate rule from prompt 01 makes a retry safe after a lost response.
- The observer sees a state per report: waiting, sending, sent, failed. After the server confirms a report, the phone deletes its audio and text and keeps the status and the receipt in "My reports" (S5.3). A seized phone then shows that reports exist and nothing of what they say.
- Storage pressure: warn the observer at a sensible queue size and keep the oldest reports.
- iPhones have no Background Sync: the queue flushes when the app opens. Say so on screen for iOS users.

## Step 6: PWA

- Web app manifest, icons, `vite-plugin-pwa` (or Workbox by itself) to precache the app shell and the polling-unit list.
- An update flow that prompts the observer and keeps each queued report.
- The observer app loads and records with no network after its first visit.
- iPhones raise no install prompt. Show "Share, then Add to Home Screen" steps only if the experiment in step 3 allows installation there.
- Check the first-load JavaScript against the 200 KB budget.

## Step 7: test on a real network

`adb reverse` keeps working in airplane mode, since it runs over USB, so it fakes the demo. Use an HTTPS URL over mobile data or Wi-Fi: a tunnel to the dev server, or the hosted demo if Azure credits have landed. Ask Tofa before installing a tunnel client. Synthetic data only; close the tunnel after the test.

## Out of scope

Audit log, receipts, checkpoints (prompt 05). Review actions (prompt 06). Spoken prompts.

## Acceptance checks

1. Unit and integration tests pass, including: invite single use under two concurrent requests, signature verification with good and tampered payloads, revoked device, replay of the same report, a payload whose key order differs.
2. Demo moment 1 on Tofa's iPhone, over a real network, with the app open in the foreground, three times in a row. Time each run.
3. Kill the browser with a report queued. Reopen it: the report sends.
4. Lose the connection mid-upload: one row lands, no duplicate.
5. On Bunmi's Android phone: demo moment 1 passes, and a report queued offline sends through Background Sync after the browser closes and the network returns. If her phone is out of reach that day, say so in the log entry and book the test.
6. A request to a dashboard route without a session returns 401. An observer's device signature opens no coordinator route.
7. Lighthouse reports the observer app as installable. Record the bundle size.
8. Database review: `devices` holds a key and timestamps, nothing that names a person.
9. On the iPhone: the device key survives closing Safari and restarting the phone. Record the iOS version in `docs/IOS_NOTES.md`, section 9.

## Stop and ask

- Any change to the payload v1 format.
- A browser that lacks non-extractable P-256 keys in IndexedDB.
- A wish to store anything about the observer beyond the device key.

## Finish

Log entry. Update `docs/API_REFERENCE.md` and the STRIDE table in `docs/ARCHITECTURE.md`. Add any limit you found to the notes in `docs/SAFETY_AND_LIMITATIONS.md`.
