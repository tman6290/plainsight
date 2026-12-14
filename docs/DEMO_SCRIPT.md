# Demo script

Owner: Bunmi, with Tofa. Draft by Fri 11 Dec. Video recorded Sat 12 Dec 2026. Limit: 3 minutes. Demo Day: Tue 15 and Wed 16 Dec, unconfirmed since the organisers' Slack post of 9 Dec. Grand Finale: Sat 19 Dec 2026.

Note, 10 Dec: winning teams record a second video, 2 minutes, for the finale (the solution, how the team built it, the team's experience). The organisers send its specifications to winners. It is separate from this 3-minute demo video.

Status: outline. Time each beat with a stopwatch during rehearsal and cut until the run fits.

## The two moments the video must show

1. **Offline to dashboard.** Airplane mode on. Record a Hausa report on an Android phone. Airplane mode off. The translated, categorised record lands on the dashboard.
2. **Tamper evidence.** Edit a stored report in the database. The dashboard flags the mismatch. The observer's receipt proves the original.

## Beats (target times to adjust)

| Time | Beat | On screen |
| --- | --- | --- |
| 0:00 to 0:20 | The problem, in one observer's words | Title, one sentence |
| 0:20 to 1:20 | Moment 1 | Phone and dashboard side by side |
| 1:20 to 1:50 | The coordinator reviews: audio beside transcript, confirm or correct, reject with a reason | Dashboard |
| 1:50 to 2:30 | Moment 2 | Database edit, dashboard flag, receipt check |
| 2:30 to 2:50 | Measured results per language, and one stated limit | Results table |
| 2:50 to 3:00 | Close: the tool flags, people decide | Title |

## Setup checklist

- Phone reaches the API over HTTPS on a real network (a tunnel or the hosted demo). `adb reverse` keeps working in airplane mode and would fake the result.
- Seeded database with a handful of earlier reports.
- A Hausa speaker, or a recorded Hausa clip played aloud. Say which one the video uses.
- A backup recording of each moment.
- Screen recorder on the laptop, a second phone filming the first.

## Questions judges may ask

Collect them here with a one-line answer each. Start with: Who can read the audio? What stops a coordinator from burying a report? What does a signature prove, and what does it leave open? How did the team verify the AI-written code?

## Draft notes from the build

**DRAFT FOR BUNMI, 2 Dec 2026.** Claude Code prepared this section from facts already in the repo, so that the document's sections have material to start from. Nothing above it was changed. It needs Bunmi's judgement, wording and sign-off before any of it counts as the team's statement. Delete this note, and the words "draft", once she has made the text her own.

### Getting the demo stack up

- On the laptop, with Docker Desktop open: copy `.env.example` to `.env`, set the two passwords, run `docker compose up --build`, and wait for "Plain Sight demo data is ready". The lines under it give the dashboard address, the demo admin's password and three invite links. The first run downloads the model weights and takes a long time; do it the day before.
- For the video, the GPU models are better and faster: start the model service with the GPU override (`README.md`, quick start).
- Set `AUDIO_RETENTION_HOURS=0` in `.env` to show audio deletion within the recording.
- Moment 2, step by step: `docs/demo/moment-2.md`.
- The phone needs HTTPS: `docs/IOS_NOTES.md`, section 2.

### First answers to the judges' questions, from the repo

Each needs Bunmi's wording and a rehearsal.

- **Who can read the audio?** A signed-in coordinator, on the review desk, until the recording is deleted after review. The observer's phone deletes its copy once the server confirms receipt. No one else: the audio route needs a session.
- **What stops a coordinator from burying a report?** There is no delete. A rejection needs a reason, is logged with the coordinator's id, and the observer's phone shows "not accepted" with the kind of reason. The observer holds a signed receipt that proves the report arrived.
- **What does a signature prove, and what does it leave open?** Which enrolled device sent the report, and that nobody changed it since. Not that the report is true, and not who held the phone.
- **How did the team verify the AI-written code?** Tests beside each feature, a security requirement list with a named proof per row, and a log of each AI-assisted change with the checks run (`docs/AI_ASSISTANCE_LOG.md`). Say honestly where Tofa's own review stands on the day.
- **How accurate is it?** Point to the per-language table in `docs/EVALUATION_REPORT.md` and name the weakest language. Until the test set is scored, say that the only speech numbers are on public read speech.
- **Could a party use it?** It takes no reports from the public, holds no voter data, and the party-swap test shows the triage output ignores which fictional party a report names.
