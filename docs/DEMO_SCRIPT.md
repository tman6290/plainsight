# Demo script

Owner: Bunmi, with Tofa. Limit: 3 minutes. The video, `docs/demo/plainsight-demo.mp4`, runs 2 minutes 24 seconds; on 24 Dec 2026 the organisers had not said whether the submission needs one. Live judging: Mon 18 to Tue 19 Jan 2027. Grand Finale: Wed 27 Jan 2027. Winning teams record a second, 2-minute video for the finale; the organisers send its specifications to winners.

## How the video was made

An automated browser session (Playwright) drove the running prototype with synthetic data: the observer app at phone width beside the dashboard. A synthetic Hausa voice speaks the scripted observer report, because no team member speaks Hausa, and an AI narration voice reads the captions. `docs/AI_ASSISTANCE_LOG.md`, 14 Dec, lists the tools. No real observer, voter or election data appears.

## The two moments the video shows

1. **Offline to dashboard.** With no signal, the observer records a Hausa report. The phone signs it and holds it. The network returns, the report reaches the dashboard, and the open models suggest a transcript, an English translation, a category and a severity.
2. **Tamper evidence.** Acting as the database owner, we edit a stored report. The dashboard's integrity check flags the mismatch, and the observer's receipt still proves what she sent. `docs/demo/moment-2.md` gives the steps.

## Beats as recorded

| From about | Beat |
| --- | --- |
| 0:00 | Title: Plain Sight, Track 5, Team Farinu. "She has no signal, and she thinks in Hausa." |
| 0:09 | The phone is set up from an invite; the observer picks Hausa and records. |
| 0:36 | Offline: the report waits on the phone, signed. |
| 0:45 | Back online: the report reaches the queue and the AI suggests. |
| 1:03 | The coordinator decides: confirm or correct, and reject with a reason. The observer sees the outcome. |
| 1:21 | The signed receipt and the hash-chained log. |
| 1:39 | Moment 2: the database edit, the dashboard flag, the receipt that still holds. |
| 1:57 | Speech accuracy per language on the team's recorded clips, with the sample size stated. |
| 2:15 | Close: "The tool flags. People decide." |

## Live demo at the judging days and the finale

- Hosted, live since 22 Dec 2026: the observer app (https://plainsight-observer.southafricanorth.cloudapp.azure.com) and the dashboard (https://plainsight-dashboard.southafricanorth.cloudapp.azure.com) on the hackathon's Azure (`deploy/azure/README.md`). It runs the CPU models: the AI step took about 12 seconds for a voice report of 9.5 seconds in English. Nobody has timed a Hausa, Yorùbá, Igbo or Pidgin voice report there. A judge signs in to the dashboard as `demo-admin`, creates an invite, and opens its link on a phone.
- On the CPU models, which the hosted demo runs, the Hausa clip of the video got a transcript, a poor translation and no category (laptop stack, 25 Dec 2026). To show a suggestion live, type a report or speak an English one: "Voting materials arrived two hours late at the polling unit" got logistics delay, severity 2.
- Laptop fallback: `docker compose up --build` (README, quick start A). Do the first run the day before: it downloads about 5 GB of model weights.
- A phone needs HTTPS for the microphone, Web Crypto and the service worker. The hosted demo has it; on a laptop, use a tunnel (`docs/IOS_NOTES.md`, section 2). `adb reverse` keeps working in airplane mode and would fake moment 1.
- `AUDIO_RETENTION_HOURS=0` shows audio deletion within the demo. The hosted demo sets it.

## Questions judges may ask

- **Who can read the audio?** A signed-in coordinator, on the review desk, until the API deletes the recording after review. The observer's phone deletes its copy once the server confirms receipt. No one else: the audio route needs a session.
- **What stops a coordinator from burying a report?** There is no delete. A rejection needs a reason. The API logs the rejection with the coordinator's id, and the observer's phone shows "not accepted" with the kind of reason. The observer holds a signed receipt that proves the report arrived.
- **What does a signature prove, and what does it leave open?** Which enrolled device sent the report, and that nobody changed it since. Not that the report is true, and not who held the phone.
- **How did the team verify the AI-written code?** Tests beside each feature, a security requirement list with a named proof per row, and a log of each AI-assisted change with the checks run (`docs/AI_ASSISTANCE_LOG.md`). Each entry there says whether a person has signed it off.
- **How accurate is it?** Point to the per-language table in `docs/EVALUATION_REPORT.md` and name the weakest language. On the team's seven recorded clips Hausa is the strongest and Yorùbá the weakest; say that the sample is two or three clips per language and that no native speaker checked the references.
- **Did observers try it?** No. Usability sessions, coordinator timing and native-speaker review: Not run. The team had no participants and recruits none before submission. `docs/SAFETY_AND_LIMITATIONS.md`, section 5, lists what a pilot would need.
- **Could a party use it?** It takes no reports from the public, holds no voter data, and the party-swap test shows the triage output ignores which fictional party a report names.
