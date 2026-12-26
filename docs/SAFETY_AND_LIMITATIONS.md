# Safety, Privacy and Limitations Statement

Organisers' template (`docs/05_templates/SAFETY_AND_LIMITATIONS.md`, CC BY 4.0, Rise Networks), copied at commit `47ea94a`. Owner: Bunmi, with Tofa on the technical rows. A person ticks a compliance box only after checking it against the evidence beside it.

Required for submission. Be candid: honest limits score better than hidden ones.

## 1. Compliance with hackathon rules
- [ ] No live/institutional system accessed or tested
- [ ] Only synthetic, public or authorised data
- [ ] Nonpartisan; no persuasion or microtargeting
- [ ] Human oversight for consequential decisions

The evidence behind each box:

| Box | Evidence in the repo | What a person checks before ticking |
| --- | --- | --- |
| No live or institutional system accessed or tested | The code calls its own API and its own model service only. No INEC endpoint, portal or dataset appears in code, tests or docs (`docs/RED_LINES.md`, general rule 2). Model weights and public test clips come from the Hugging Face model hub. | The list of outside addresses the code contacts (model hub, PyTorch and package indexes): none is an electoral system. |
| Only synthetic, public or authorised data | Polling units, training reports and demo reports are the organisers' fictional starter pack. The harness's own sets are synthetic. Speech models were scored on two public corpora under CC BY 4.0. The team's test set holds volunteers' recordings. Each speaker agreed verbally before recording, to evaluation by the team only; the team holds no written record. No recording is published. `docs/THIRD_PARTY_LICENCES.md` lists each dataset. | That each volunteer agreed verbally to evaluation by the team, which no written record shows, and that no recording names a real person, party or polling unit (one that did, `ig-002`, was withdrawn). |
| Nonpartisan; no persuasion or microtargeting | Categories describe process events. Test data uses fictional parties. The party-swap test changed no output (`eval/results/neutrality.json`). No sentence from the public Pidgin news corpus, which names real politicians, is in the repo. | The red-line sweep of `docs/submission-gap-report.md`, section 3, run again on the released commit. |
| Human oversight for consequential decisions | A coordinator confirms, corrects, merges or rejects each report; nothing exports before review; no delete; the API logs each decision (`docs/ARCHITECTURE.md`, section 5). | A walk through the review desk. |

## 2. Risk register

Likelihood and impact assume a pilot run by one observer group, with the safeguards below in place.

| Risk | Who could be harmed | Likelihood | Impact | Mitigation | Residual |
|---|---|---|---|---|---|
| False positive: the AI suggests a serious category for an ordinary report | The coordinator (time); a polling unit's officials, if a coordinator acted on the suggestion alone | Medium | Medium | The suggestion is a label beside the original text and audio. A coordinator decides. Low confidence gives no suggestion. | A hurried coordinator may confirm without reading. |
| False negative: a serious report gets a mild suggestion, or a wrong translation hides it | The observer and the voters the report concerns | Medium | High | Unreviewed reports all stay in the queue; a report with no suggestion ranks just under the top severity; the audio plays beside the transcript. | A serious report ranked low waits longer. Yorùbá translations, and Igbo translations of voice reports, are unreliable. |
| Bias against a language or group | Observers who report in Yorùbá or Igbo; speakers whose accent or dialect the models handle badly | High | Medium | Typed reports in each language; original text and audio kept; per-language numbers published with the weakest language named (`docs/EVALUATION_REPORT.md`). | Accent, gender and age effects are not measured. The observer app's interface is in English only. |
| Privacy breach or re-identification of an observer | Observers | Low | High | No name, phone number, email, position or network address stored; a device key and a single-use invite only; audio deleted after review; exports carry no device id. | A voice identifies its speaker until deletion. The coordinator knows who received each invite. A small polling unit narrows the field. |
| An unverified accusation against a named person leaves the system | The named person | Low | High | The tool publishes nothing. Exports hold reviewed reports only and mask names by default; an unmasked export is admin-only and logged. | Masking misses a name with no title before it (`eval/results/masking.json`). The observer group decides what happens to an export after download. |
| Misuse by bad actors: false reports, a stolen phone, a stolen coordinator password | Observers, officials, the observer group's credibility | Medium | High | Invite-only enrolment, device signatures, revocation, sign-in locks, role checks, an audit log of each action. | A signature proves origin, not truth. No second factor for coordinators. An admin could enrol a phone of their own. |
| Adversarial manipulation: instructions hidden in a report, a crafted audio file | The coordinator, the queue's order | Medium | Medium | The triage model counts words and writes no text; outputs come from a fixed list; injection strings changed nothing in tests (`eval/results/robustness_text.json`); media limits and a locked-down decoder. | Word choice can tilt a word-counting model. No outside security test. |
| Over-reliance by users | Everyone the reports concern | Medium | High | Labels ("Machine translation", "Needs manual review"), confidence shown, the reason line, corroboration shown as a hint only. | No coordinator has used the desk under time pressure, and none will before the submission (section 5). |
| Tampering by an insider with database access | Observers, and anyone relying on the evidence | Low | High | Signed payloads, a hash-chained log, receipts on phones, signed checkpoints, a tamper check on a schedule. The API's own database login cannot change the audit log, delete a report or edit a report's signed fields. | Detection, not prevention. A rewrite before the first checkpoint leaves the server goes unseen. |

## 3. Privacy and data protection

- **Personal data held.** Voice audio, until deleted after review. Report text, which can name a person. A coordinator's username and password hash. Nothing else: no observer name, phone number, email, position, network address or user agent, and a test pins the database's column list.
- **Minimisation.** The observer picks a polling unit from a list; the app asks for no location permission. A device row holds a public key and timestamps and no link to the invite that enrolled it.
- **Retention and deletion.** Audio goes 24 hours after the first review by default (`AUDIO_RETENTION_HOURS`; the hosted demo sets 0, so audio goes at the next sweep after review), and the API logs the deletion. The phone deletes a report's text and audio once the server confirms it. Reports and the audit log stay for the life of a deployment; there is no delete.
- **Access controls.** Two roles. Coordinators review and make masked exports. Admins also issue invites, revoke devices and make unmasked exports. Sessions end after 30 idle minutes.
- **Where processing happens.** On the operator's own machine: the laptop, or the hosted demo's machine on the hackathon's Azure, where the models run beside the API. By default, no hosted model or API receives speech or text. The optional Azure speech provider (off by default; section 4) is the one exception.
- **Lawful basis and consent.** Not settled for a pilot: the lawful basis under the NDPA 2023, the consent wording for observers, and who the data controller would be. The test set rests on each volunteer's verbal agreement, given before recording, to evaluation by the team only. The team holds no written record of it. A legal review is a condition in section 5.

## 4. Known limitations

### What the evidence proves and what it leaves open

- A signature proves which device sent a report and that nobody changed it since. It says nothing about the truth of the report, and nothing about who held the phone.
- A receipt proves that the server received an exact report at a time. It does not show that a coordinator has read it.
- The app makes tampering visible and costly. People choose how to act on the evidence.
- The tamper check is detection, not prevention. A person with database access can still change a report. The check then says which record differs and how. It does not say who changed it or why, and it rules on nothing.
- The window before the first checkpoint: until a signed checkpoint has left the server (to a phone, or to a file the team publishes), a person who controls the database and rewrites the whole log leaves no trace. The server signs a checkpoint every 15 minutes by default. Publishing one outside the server is a manual step (`npm run checkpoint:export`), and nobody has made it a routine yet.
- A person who holds both the database and the server signing key can rewrite the log and sign it again. Only a checkpoint or a receipt kept elsewhere exposes that.
- Entries removed from the end of the log, after the latest checkpoint, show only when someone checks a receipt for one of them.
- A phone trusts the first server key it sees and keeps it. A phone that first met a false server would trust the false key.
- The log's entries are readable without sign-in, so that the holder of a receipt can check it. They hold ids, hashes and times: no report text, no polling unit, no device id and no signature. Entries written before 26 Dec 2026 do hold signatures and device ids (section 4). The time each report arrived is visible to anyone who can reach the API.
- Reports received before the audit log existed carry entries marked as backfilled, written on the day of the backfill. The log cannot vouch for what happened to them before that day.
- The key file's permissions protect it on Linux. On the Windows development laptop the folder's own rights apply.

### Language and AI

- Accuracy differs by language. On the team's own test set the reading is a first one only: seven recorded clips, two or three per language, in Hausa, Yorùbá and Igbo, with references that no native speaker has checked (measured 14 Dec 2026). More clips, a native speaker's check and a second labeller: Not run. The team had no participants and recruits none before submission. A wrong reference or label moves a score either way, the intervals stay wide, and Pidgin and English have no score on the team's own recordings. Yorùbá is the weakest language for speech. Every other speech number comes from public read speech (`docs/EVALUATION_REPORT.md`).
- Natural speech is far harder than public read speech. On the team's first eight clips (6 Dec 2026), word error rate per clip ran from 47% to 95%; Hausa was the best, Yorùbá and Igbo the worst (`docs/MODEL_CARD.md`, "First run on the team's clips").
- The transcript of a voice report has no punctuation, joins words and spells by ear. A coordinator who reads the language can often follow it. The translator cannot.
- Machine translation is uneven. On public test sentences (chrF++ out of 100, typed text then speech): Hausa 51 and 39, Igbo 47 and 29, Yorùbá 31 and 24 (rerun on 6 Dec 2026 after the change to the translator; before it, 54 and 41, 50 and 28, 31 and 23). The dashboard labels each translation and keeps the original text and audio beside it. A coordinator who does not read the language must not act on a Yorùbá translation, or on an Igbo translation of a voice report, alone. On a machine with no GPU, such as the hosted demo, the fallback translator is far weaker in all three.
- A passing translation can still hold an invented sentence: one of the two Hausa clips of 6 Dec ends in one. A translation of a voice report is a hint, never a record.
- The translator withholds an output that is 40% or more source words, or that loops. A report that mixes much English into Hausa, Yorùbá or Igbo is therefore more likely to have its translation withheld. The loop check can also reject a sound translation in which the speaker repeats one phrase.
- The service does not translate Nigerian Pidgin. The triage model reads it as it stands.
- The triage model counts words. It suggests a category from a fixed list and a typical severity for that category, and stays silent when unsure: at the starting threshold it gave no suggestion for four in five synthetic test reports. It was trained and checked on synthetic text only, and it abstains on natural speech far more often. A native speaker's review of its synthetic Pidgin lines: Not run. The team had no participants and recruits none before submission.
- The AI's reason line is a fixed sentence per category. It does not explain which words led to the suggestion.
- With no language chosen, the service can tell Hausa, Yorùbá and English apart, and cannot recognise Igbo or Pidgin.
- A clip of silence gets no transcript. A clip of noise can get a few invented words from the speech model; the triage model then gives no suggestion. Noise and a low bitrate both raised the speech error rate in every language on public clips (`eval/results/robustness_audio.json`).
- The demo data is filed by a throwaway device that the demo admin enrolled for itself. Its sentences come from the organisers' synthetic set, which the triage model trained on, so its suggestions on them show the flow and say nothing about accuracy.
- A report filed while the model service cannot be reached waits, and the API processes it once the service answers. Nothing on the dashboard says the service is down; the report reads "With the AI" until then. A report the service fails on three times ends as "The AI check failed", and the coordinator categorises it by hand.
- Each model runs on the operator's own machine. One optional exception exists and is off by default: an operator who sets `AZURE_SPEECH_KEY`, `AZURE_SPEECH_ENDPOINT` and `STT_PROVIDER=azure` (or a language override) sends each Hausa, Yorùbá, Igbo or English recording to Microsoft's Azure LLM Speech service. The recording then leaves Nigeria for a European region, because the service has no African region. Only the audio and a language code go; no report id, device id or polling unit. Pidgin never goes. Microsoft's documentation, read on 4 Dec 2026, says the call stores no audio or transcript after it answers. This path ran against Azure once, on 22 Dec 2026, with public clips only, from a test resource in North Europe that was deleted the same day. No deployment uses it.

### Review and exports

- The software decides nothing. The queue ranks, the rule links and the AI suggests; a coordinator confirms, corrects, merges or rejects each report. The one action no person triggers is audio deletion, and it runs only on a report a person has already reviewed.
- A link between two reports is a hint to look. Two reports that agree prove nothing by themselves; several observers can be wrong together, and one observer could file twice.
- The rule links reports only once both have a category. A report the AI gave no suggestion for links to nothing until a coordinator categorises it.
- Name masking catches a name that follows a title (Alhaji, Chief, Mr, Hon, Mallam, Oga and others, 79 in all) or a phrase such as "named" or "called". It misses a bare name ("Musa told voters to leave"), a name written in lower case, a name after a comma or on the line below its title, and a name the speech model misspelt. It masks only the English text. Read an export before sharing it. The masking scores come from invented names. A native speaker's check of those names: Not run. The team had no participants and recruits none before submission. So nobody has confirmed that they are typical, or that no pair matches a known person.
- The tool publishes nothing. An export is a file a coordinator downloads; the observer group decides what happens to it next.
- An unmasked export can name people. Only an admin can make one, and the log records that it was made.
- A coordinator sees report text unmasked on the review desk, because the review needs it.
- Audio of a report nobody reviews stays on the server. Until it goes, the recording identifies its speaker.
- A review records which coordinator decided. Shared coordinator accounts defeat that.
- Until 26 Dec 2026 the public audit log let a technical reader work out which reports came from the same phone, and when. For a voice report whose recording was deleted, the log also gave away the polling unit. The team fixed this on 26 Dec 2026 (`docs/final-audit.md`, finding 1). Entries written before the fix keep the link, because the log cannot change, so each demo database needs a fresh start. The hosted demo ran the older code on that date.
- The log still shows when each report arrived, and a report id holds the time of capture. With few phones in use, those times alone can point to one.
- Someone who already holds a device id, such as an admin or the holder of an old copy of the log, can still test it against a report's hash.
- A recording can outlast the retention window in two cases: its AI check never finished, or the server failed while it stored the report.
- The observer sees the kind of reason for a rejection, from a list of six, and never the coordinator's own words.
- The queue ranks the 5,000 most recent reports in the API's memory. An older report then opens as "not found" and is missing from exports, with no notice, although the database keeps it. A deployment with more reports needs ranking in the database.
- The category list is the team's draft (`packages/shared/data/categories.json`); no partner observer group has confirmed it.

### Phones and offline use

- A browser-held key is weaker than a phone's hardware keystore. Roadmap: a native wrapper with hardware-backed keys.
- If the browser refuses persistent storage, it may clear the device key and any waiting report under storage pressure. The app says so at setup.
- On an iPhone, a Safari tab and a Home Screen app keep separate storage, and Safari clears a site's storage after seven days without a visit. A lost device key means a new invite from the coordinator.
- Background sending needs a browser with Background Sync (Chrome on Android). On an iPhone the queue sends only while the app is open, and an outcome arrives only when the app is open and online.
- A report waiting to send sits on the phone in full, text and audio, until the server confirms it. A seized phone shows those reports. After confirmation the phone keeps the status and the server's answer only.
- A report the server refused stays on the phone, marked "Not sent", until the observer acts.
- The observer app's interface is in English only. A native speaker's review of the language labels it shows: Not run. The team had no participants and recruits none before submission. A label may read wrongly to the people it is for.
- Usability sessions with observers and timed sessions with coordinators: Not run. The team had no participants and recruits none before submission. Nobody knows how long a report takes to file, how complete it comes in, or whether the AI's suggestion helps or misleads a coordinator in a hurry.
- The team tested on one iPhone, and ran the offline queue, receipts and review desk in desktop browsers and phone-sized browser windows. No accredited observer has used the prototype in the field.

### Accounts and access

- Whoever holds an unlocked, enrolled phone can file signed reports until an admin revokes the device. The device list shows a fingerprint and no name, so the admin needs the fingerprint from the observer, or revokes by elimination.
- An invite link is a bearer credential until it expires (24 hours by default; 7 days on the hosted demo, so judges can use it). Whoever opens it first enrols their phone. Hand it over in person or by a private message.
- The coordinator knows who received each invite. Anonymity holds towards outsiders and in exports, and stops at the observer group's own coordinator.
- Coordinator accounts have a password and no second factor.
- The API counts sign-in attempts per username and across the API; nginx adds limits per network address. On a laptop every browser reaches nginx from one address, so those act as one shared limit. On the hosted demo nginx takes the client address from the HTTPS proxy in front, and passes none to the API.
- Someone who knows a coordinator's username can keep that account locked for up to 15 minutes at a time by guessing.
- Rate limits and sign-in locks live in the memory of one API process. A restart clears them.
- The status request cannot be replayed within one run of the API. A restart forgets the nonces, so a request captured in the 5 minutes before a restart could be replayed once after it. It reads statuses only.
- The dashboard's routes accept requests from the observer app's origin as well as the dashboard's, because both are allowed origins. A session cookie scoped to the dashboard's host and the CSRF token still stand in the way.

### Operations

- The volunteers who recorded the test-set clips agreed verbally, before recording, to evaluation by the team only. The team holds no written record, so it cannot show a third party what each speaker agreed to. Until 26 Dec 2026 these documents said the agreement was in writing. That was wrong.
- The volunteers sent those clips as WhatsApp voice notes, so a third-party service carried them and copies may remain in the chats. The team sent no clip to a speech or AI service, put none in the repository and used none in the demo video. Claude Code, a cloud service, read the reference text of the clips to set the labels.
- No independent security review and no load test.
- `pip-audit` on 25 Dec 2026 reported `transformers`, `filelock`, `setuptools` and `pip`. By their descriptions, none of the faults can be reached through this service (`docs/SECURITY.md`, section 14, prompt 14). `npm audit` on 25 Dec 2026: no advisory in a production dependency, one low advisory in a development dependency (`minimatch`).
- A CI workflow that runs the tests, the audits and a secrets scan on each push is written, and nobody has recorded a result from it. Until someone does, count only the runs made by hand.
- The GPU container setup builds and has not been run end to end. The hosted demo runs the CPU models.
- The dashboard's session cookie is marked `Secure`. Chrome, Edge and Firefox accept it on `http://localhost`; Safari does not, so the dashboard on a laptop needs one of the first three.
- AI tools wrote most of the code. `docs/AI_ASSISTANCE_LOG.md` records each piece of work with the checks run, and marks which entries a person has signed off.

## 5. Conditions for further testing

Before any pilot:

- Written authorisation from the observer group running it, and no contact with any electoral system.
- An independent security review.
- A data-protection review under the NDPA 2023: lawful basis, consent wording, a written record of each speaker's consent, and the data controller.
- A partner observer group's sign-off on the category list.

The team also planned the checks below, and each needs people. Status of every one on 24 Dec 2026, final for the submission: Not run. The team had no participants and recruits none before submission. The harness for them is in the repository (`eval/README.md`).

| What a pilot would need | Why the numbers need it |
| --- | --- |
| Usability sessions with observers, some with low literacy or a disability | Time to file, completeness and ease of use are unknown. |
| Coordinators timing real queues, with and without the AI suggestion | Time saved, agreement with the AI and over-reliance are unknown. |
| A native speaker's review of each reference transcript and translation in the test set | Speech and translation scores rest on unchecked references. |
| Native speakers' ratings of the machine translations (adequacy, 1 to 5) | chrF++ compares strings. It does not say whether the meaning survived. |
| A native speaker's review of the synthetic Pidgin lines | The triage model trained on them, and the party-swap, robustness and masking tests use them. |
| A native speaker's review of the language labels, and of any translated interface text | The app shows the labels as the team wrote them. |
| A second labeller for category and severity, working apart from the first | Each row has one labeller, an AI tool, so label error and disagreement are unknown. |
| More clips: 25 or more per language, Pidgin and English included, recorded in the field by accredited observers on their own phones and networks | Two or three clips per language give a smoke test. Pidgin and English have none. |
| Test-set reports that name a fictional party or person, with the names marked by hand | The party-swap and masking scores come from synthetic text only. |
| A native speaker's check of the invented names in the masking data | Nobody has confirmed that they are typical, or that no pair matches a known person. |
| A person outside the team setting up the stack from the README alone | Only the team's tools have done it (`docs/fresh-clone-test.md`). |

## 6. Statement
"This prototype is not approved for operational electoral deployment." Signed: Tofarati Farinu, 14 Dec 2026
