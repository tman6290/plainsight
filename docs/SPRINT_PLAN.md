# Sprint plan: 28 Nov to 13 Dec 2026

Repo copy of the Team Farinu sprint plan, taken on 28 Nov 2026. The team's planning doc stays the master. Update this copy when the plan changes.

Update, 1 Dec 2026: the organisers confirmed the deadline on Slack (#announcements): Monday 14 Dec 2026, 12:00 PM. Their repo still says 13 Dec. They gave no time zone, so assume WAT. The team target stays Sun 13 Dec, with Monday morning as buffer. The same day they told finalists to build without waiting for mentors. No mentors assigned yet.

Update, 10 Dec 2026: Slack, 9 and 10 Dec. The deadline stands at Mon 14 Dec, 12:00 noon. The submission now needs a deployment URL on the hackathon's own Microsoft Azure, alongside the repository URL, so the hosted demo moves from stretch to must ship. Azure access comes by invitation link, due 10 Dec. The Grand Finale is Sat 19 Dec; the organisers have not restated Demo Day on 15 to 16 Dec. Winners record a separate 2-minute video for the finale. `docs/ORGANISER_UPDATES.md` has the detail.

Update, 24 Dec 2026: the plan below is history. The deadline moved to Fri 8 Jan 2027 (email, 18 Dec), with no time of day published. Preliminary judging: 11 to 15 Jan. Live judging: 18 to 19 Jan. Grand Finale: 27 Jan 2027. The hosted demo is live since 22 Dec. Tofa's rulings of 24 Dec: the build ends, and the team recruits no more volunteers. For the usability test, the native-speaker reviews, the second labeller, the rest of the 25 reports per language and the outside person's setup run in the tables below, the status is final: Not run. The team had no participants and recruits none before submission. `docs/SAFETY_AND_LIMITATIONS.md`, section 5, carries them as what a pilot would need.

| What is left | Who | By |
| --- | --- | --- |
| Review, sign-offs and the four compliance boxes | Tofa | Before the submission |
| Merge, push, tag, set the repository to public | Tofa | Before the submission |
| Submit once the link is published | Tofa | Fri 8 Jan 2027 |
| Keep the hosted demo up, then tear it down | Tofa | After Wed 27 Jan 2027 |

## What ships by 13 December

The app takes a spoken report in Hausa, Yorùbá, Igbo, Pidgin or English and puts a translated, categorised, signed record in front of a human coordinator.

**Must ship**

- **Observer app:** join by invite link or QR, pick a polling unit, record or type a report, file it offline, see its status, keep a signed receipt.
- **AI service:** transcribe, translate to English, suggest a category and severity with a confidence score.
- **Coordinator dashboard:** ranked queue, audio beside the transcript, confirm, correct, merge or reject with a reason, export to CSV and JSON. No delete button.
- **Trust layer:** device signature, hash-chained audit log with a published checkpoint, tamper check, no reporter identity, no GPS, audio deleted after review.
- **Evidence:** a per-language accuracy table from our own hard test set, a party-swap neutrality test, failure cases, usability timings.
- **Hosted demo on Azure** (added 10 Dec): the stack deployed on the hackathon's Azure, with a URL to submit.

**Stretch, if weekend 2 lands on time:** corroboration by meaning, spoken prompts for observers who cannot read.

**Out:** extra languages, a chatbot, spoken replies, WhatsApp or USSD, a public reporting lane for citizens, any real election data or live system.

## Two demo moments the build must pass

1. Airplane mode on, record a Hausa report on an Android phone, airplane mode off, and the translated record lands on the dashboard.
2. Edit a stored report in the database, and the dashboard flags the broken hash chain while the observer's receipt proves the original.

Note, 30 Nov: Tofa's test phone is an iPhone, and Bunmi's is an Android. Demo moment 1 stays on Android, on Bunmi's phone. Tofa's iPhone covers day-to-day testing. `docs/IOS_NOTES.md` has the detail.

## Milestones

| Dates | Build (Tofa, with Claude Code) | Prompt | Data, tests and docs (Bunmi) | Done when |
| --- | --- | --- | --- | --- |
| Sat 28 to Sun 29 Nov | Private repo and scaffold. Walking skeleton: the observer app files a typed or recorded report, the API stores it, the dashboard lists it. | 01 | Draft categories and validation rules. Line up Yorùbá and Igbo speakers. Start the hard test set. | A report filed on a phone shows on the dashboard. No AI yet. |
| Mon 30 Nov to Wed 2 Dec | Run the speech bake-off and pick a model per language. The AI service returns transcript, English translation, category, severity and confidence. | 02, 03 | Collect 15 clips per language from speakers. Pull Hausa clips from FLEURS and Common Voice. Label them. | One clip per language runs end to end. The bake-off table sits in the repo. |
| Thu 3 to Fri 4 Dec | Offline queue with retry and duplicate-safe upload. Join by invite link or QR. Device signing key. | 04 | Finish test set v1: 25 reports per language, paraphrased and code-switched, labelled. Review the dashboard layout. | Demo moment 1 passes on an Android phone. |
| Sat 5 to Sun 6 Dec | Hash-chained audit log, tamper check and published checkpoint. Signed receipt on the observer's phone. Coordinator actions and ranked queue, with reject-with-reason and no delete. Corroboration by rule. Report status for the observer. Audio deletion, name masking, export. | 05, 06 | Test each flow on two phones and log bugs. Draft the problem statement and datasheet. | Demo moment 2 passes. **Feature freeze, Sun 6 Dec.** |
| Mon 7 to Wed 9 Dec | Evaluation harness: error rate per language, triage accuracy with confidence intervals, party-swap neutrality test. Fix bugs from testing. | 07 | Usability test with 3 to 5 consented people: time-to-file and completeness. Quick WCAG audit. Collect failure cases. | The evaluation report holds measured numbers for each language. |
| Thu 10 to Fri 11 Dec | README, architecture with STRIDE table, Model Card, AI-assistance disclosure. Fresh-clone test. Azure deploy, required since 10 Dec: propose it, get Tofa's go-ahead, aim for a live URL by Sat 12 Dec. | 08 | Safety and Limitations, Datasheet, methodology, demo script. Final app name. | A person outside the team runs the app from the README alone. |
| Sat 12 Dec | Record the 3-minute video and a backup. Flip the repo to public with its licence. | 09 | Dry-run the submission against the checklist. | Each submission item sits in the repo or the form draft. |
| Sun 13 Dec | Submit today (team target): the Azure deployment URL and the repository URL. Official deadline: Mon 14 Dec, 12:00 noon. | | Confirm receipt with the organisers. | Submission acknowledged. |
| Mon 14 to Wed 16 Dec | Buffer until 12:00 noon on Mon 14 for a failed upload or a re-submission. Rehearse the live demo on Mon 14. Demo Day on Tue 15 and Wed 16 is unconfirmed since 9 Dec. Grand Finale: Sat 19 Dec. | | Run the rehearsal clock and the question list. | Both demo moments run live inside the time slot. |

## Cut order

Demo moment 1 failing by Fri 4 Dec triggers cuts, in this order:

1. ~~Hosted demo on Azure.~~ Off the cut list since 10 Dec: the organisers require a deployment URL.
2. Spoken prompts.
3. Corroboration by meaning. Keep the rule.
4. LLM categoriser. Keep the baseline classifier.

**Protected from cuts:** offline filing, signature and audit log, human review, the per-language accuracy table.

## Risks

| Risk | Signal | Response |
| --- | --- | --- |
| A speech model fails a language | Weak bake-off score by Tue 1 Dec | Keep typed reports for that language, drop it from the voice claims, document the gap. |
| No Hausa speaker | None found by Wed 2 Dec | Score Hausa on FLEURS and Common Voice clips. State the gap in the limitations. |
| iPhones lack background upload | Safari has no Background Sync API | The app flushes the queue each time it opens. Demo moment 1 runs on Android. |
| A browser-held key is weaker than a hardware keystore | Design limit of a web app | State it in Safety and Limitations. Roadmap: a native wrapper with hardware-backed keys. |
| Azure invitation arrives late or covers too little | No invitation link by Fri 11 Dec, or no service that fits the stack | Ask in #help-and-support the same day. Since 10 Dec the organisers ask for an Azure deployment URL, so the Docker setup alone may not count. Keep it as the fallback and say so in the submission. |
| New organiser guidelines | A Slack post or a repo commit | Tofa checks Slack and the repo each evening and adjusts the plan the same day. |
| Judges probe AI-written code | Questions on Demo Day | Tofa reviews each change before merge and logs how he verified it. |
| Deadline time zone and submission method unstated | Slack (1 Dec) gives Mon 14 Dec, 12:00 PM, with no time zone and no form | Assume WAT. Submit on Sun 13 Dec. Ask in #help-and-support for the submission method. |

## Judging weights

Technical function 25%, electoral relevance 20%, security, privacy and responsible AI 20%, inclusion 15%, scalability 15%, demo and documents 5%.
