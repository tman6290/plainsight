# apps/dashboard

The coordinator dashboard: a desktop-first web app for the observer group's review desk.

| Arrives in | What |
| --- | --- |
| Prompt 01 | A table of reports with audio playback |
| Prompt 03 | Transcript, translation and AI suggestion, labelled as a suggestion |
| Prompt 04 | Coordinator login, invite creation with QR codes, device revocation |
| Prompt 05 | Tamper-check panel |
| Prompt 06 | Ranked queue, review actions, corroboration hints, export |

Rules for this app:

- No delete button. Reject needs a reason.
- AI output carries the label "AI suggestion" until a coordinator decides.
- Each action a coordinator takes writes an audit entry on the server.
- Keyboard access to each review action.

Stack: React, Vite, TypeScript. Dev port 5174.
