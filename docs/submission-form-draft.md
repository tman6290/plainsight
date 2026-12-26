# Submission form draft

Prepared on Mon 14 Dec 2026 by Claude Code for Tofa; last updated on 24 Dec. The deadline is Fri 8 Jan 2027. On 24 Dec the submission link, the time of day and the video requirement were unpublished (`docs/ORGANISER_UPDATES.md`), so the fields below follow the written rules and the Slack posts of 10 and 11 Dec. Tofa checks each answer, fills the marked gaps and submits. Nothing here has been sent.

## Answers

| Field | Answer |
| --- | --- |
| Team name | Team Farinu |
| Team members | Tofa (team lead), Bunmi (project manager). Tofa fills in full names and contact details as the form asks. |
| Track | Track 5: Election Observation and Citizen Accountability (problem statements 5A, 5B, 5C and 5E) |
| Project name | Plain Sight |
| Repository URL | https://github.com/tman6290/plainsight (private until Tofa sets it to public; check the link in a signed-out browser before submitting) |
| Deployment URL | https://plainsight-observer.southafricanorth.cloudapp.azure.com (observer app) and https://plainsight-dashboard.southafricanorth.cloudapp.azure.com (dashboard). Live since 22 Dec 2026; run `npm run azure -- status` before submitting. If the form takes one URL, give the dashboard's and put the observer app's in the description. If the deployment is not live when the form opens, use the fallback sentence below. |
| Demo sign-in for judges | Dashboard user name `demo-admin`; password from `npm run azure -- password`. Only in the form, never in the repository. A judge creates an invite on "Invites and devices" and opens its link on a phone. |
| Demo video (3 minutes at most, if asked for) | https://github.com/tman6290/plainsight/blob/main/docs/demo/plainsight-demo.mp4 (2 min 24 s). Replace with a YouTube link if the form rejects GitHub files. |
| Licence | Apache-2.0 for the code (`LICENSE`, `NOTICE`). The organisers' starter data is CC BY 4.0. |

## Fallback sentence for the deployment URL

The deployment is live since 22 Dec 2026. Use this only if it is down when the form opens and you cannot bring it back in time:

> The deployment on the hackathon's Azure has run since 22 December 2026 and is down for repair (`deploy/azure` in the repository holds the setup). Meanwhile the repository's Docker setup runs the whole prototype with one command (README, quick start A).

## Summary (100 words)

> Plain Sight is voice-first incident reporting for accredited Nigerian election observers. An observer speaks or types a report in Hausa, Yorùbá, Igbo, Pidgin or English, with or without signal. Open models prepare a transcript, an English translation, a category and a severity, each with a confidence score. The phone signs the report, the server records it in a hash-chained audit log, and the observer gets a receipt that anyone can verify. A human coordinator confirms, corrects, merges or rejects each report. The system stores no reporter identity, declares no results and rules on no fraud. Its demo data is synthetic.

## Documents

| Submission item | Path |
| --- | --- |
| Working prototype, setup and results summary | `README.md`, `docker-compose.yml` |
| Problem statement | `docs/PROBLEM_STATEMENT.md` |
| Methodology | `docs/METHODOLOGY.md` |
| Evidence: metrics, test-set description, failure cases | `docs/EVALUATION_REPORT.md`, `eval/results/`, `eval/results/failures.md` |
| Screenshots | `docs/screenshots/` |
| Model and System Card | `docs/MODEL_CARD.md` |
| Safety and Limitations | `docs/SAFETY_AND_LIMITATIONS.md` |
| Datasheet | `docs/DATASHEET.md` |
| Architecture and threat model | `docs/ARCHITECTURE.md` |
| Security requirements and proofs | `docs/SECURITY.md` |
| API reference | `docs/API_REFERENCE.md` |
| Third-party licences | `docs/THIRD_PARTY_LICENCES.md`, `NOTICE` |
| AI-assistance disclosure | `README.md` (AI assistance section), `docs/AI_ASSISTANCE_LOG.md` |
| Fresh-clone test record | `docs/fresh-clone-test.md` |
| Demo script | `docs/DEMO_SCRIPT.md`, `docs/demo/moment-2.md` |
| Demo video | Link in `README.md`, Demo section |

## AI-assistance disclosure (three sentences)

> AI tools wrote nearly all of the code and the first drafts of most documents: Claude (Fable 5.2) in the Claude app for planning, document drafts and screen designs, Claude Code (Fable 5.2, then Opus 5.5 and 5.6) for the code, and ElevenLabs for the two synthetic voices of the demo video. Tofa and Bunmi made each decision on scope, users, stack and red lines, and the team checks the work through automated tests, a fresh-clone test and an evaluation harness that reproduces each published number. `docs/AI_ASSISTANCE_LOG.md` records each piece of AI-assisted work with the checks that were run, and marks which entries a person has signed off.

## Before submitting

- The repository is public and the link opens in a signed-out browser.
- A tag sits on the submitted commit. `v1.0.0-submission` marks the state of 14 Dec 2026 (9ca78fa), so the final commit needs a new one.
- The video link plays in a signed-out browser.
- The form's identity fields are Tofa's to fill.
- After submitting: confirm receipt with the organisers and note the time in `docs/ORGANISER_UPDATES.md`.
