# apps/observer

The observer app: a mobile-first, installable web app (PWA) for accredited observers.

| Arrives in | What |
| --- | --- |
| Prompt 01 | Pick a polling unit, record or type a report, submit, list "My reports" |
| Prompt 04 | Join by invite link or QR, device signing key, offline queue, service worker |
| Prompt 05 | Signed receipts, stored checkpoints, receipt verification |
| Prompt 06 | Report status after coordinator review |

Rules for this app:

- Request no location permission. Store nothing that names the observer.
- Each string goes through the message catalogue.
- First load under 200 KB of JavaScript, gzipped.
- Works at 320 px wide, with large tap targets and visible focus.
- Microphone, Web Crypto and service workers need a secure context: `localhost` through `adb reverse`, or HTTPS.

Stack: React, Vite, TypeScript. Dev port 5173, with `/v1` proxied to the API.
