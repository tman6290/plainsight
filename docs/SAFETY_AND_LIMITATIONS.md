# Safety, Privacy and Limitations Statement

Organisers' template (`docs/05_templates/SAFETY_AND_LIMITATIONS.md`, CC BY 4.0, Rise Networks), copied at commit `47ea94a`. Owner: Bunmi, with Tofa on the technical rows. Final by Fri 11 Dec 2026. Status: template with notes. Tick a compliance box only after someone checked it.

Required for submission. Be candid: honest limits score better than hidden ones.

## 1. Compliance with hackathon rules
- [ ] No live/institutional system accessed or tested
- [ ] Only synthetic, public or authorised data
- [ ] Nonpartisan; no persuasion or microtargeting
- [ ] Human oversight for consequential decisions

## 2. Risk register
| Risk | Who could be harmed | Likelihood | Impact | Mitigation | Residual |
|---|---|---|---|---|---|
| False positive (e.g. legitimate content flagged) | | | | | |
| False negative | | | | | |
| Bias against language/group | | | | | |
| Privacy breach / re-identification | | | | | |
| Misuse by bad actors | | | | | |
| Adversarial manipulation | | | | | |
| Over-reliance by users | | | | | |

## 3. Privacy and data protection
Personal data collected (if any), lawful basis, consent, minimisation, retention, deletion, access controls, anonymisation methods.

## 4. Known limitations
What the system cannot do; conditions where it fails; performance gaps by language/region.

## 5. Conditions for further testing
Approvals needed, independent security review, user research, legal review, partner sign-off, sample size for validation.

## 6. Statement
"This prototype is not approved for operational electoral deployment." Signed: Tofarati Farinu, 14 Dec 2026

## Notes so far (28 Nov 2026)

Limits the team already knows. Move each into the right section above and keep the wording plain.

- A signature proves which device sent a report and that nobody changed it since. It says nothing about the truth of the report.
- The app makes tampering visible and costly. People choose how to act on the evidence.
- A browser-held key is weaker than a phone's hardware keystore. Roadmap: a native wrapper with hardware-backed keys.
- iPhones lack background upload. The app sends its queue each time it opens.
- On an iPhone, a Safari tab and a Home Screen app keep separate storage, and Safari clears a site's storage after seven days without a visit. A lost device key means a new invite from the coordinator.
- The team tested on one iPhone. State the Android testing done, or the lack of it.
- A voice recording identifies its speaker until deletion. Audio goes after review.
- The coordinator knows who received each invite. Anonymity holds towards outsiders and in exports, and stops at the observer group's own coordinator.
- Accuracy differs by language. Publish the per-language table, the weakest language included.
- The tamper check detects an edit and cannot prevent one.
- A rewrite of the log before the first published checkpoint goes unseen.
- No accredited observer has used the prototype in the field. No independent security review has taken place.
- Machine translation is uneven. On public test sentences (chrF++ out of 100, typed text then speech): Hausa 51 and 39, Igbo 47 and 29, Yorùbá 31 and 24 (rerun on 6 Dec 2026 after the change to the translator; before it, 54 and 41, 50 and 28, 31 and 23). The dashboard labels each translation and keeps the original text and audio beside it. A coordinator who does not read the language must not act on a Yorùbá translation, or on an Igbo translation of a voice report, alone. On a machine with no GPU the fallback translator is far weaker in all three.
- Nigerian Pidgin is not translated. The triage model reads it as it stands.
- Each model runs on the team's own machine. By default, no observer speech or text goes to a hosted model or API. One optional exception exists and is off by default: an operator who sets `AZURE_SPEECH_KEY`, `AZURE_SPEECH_ENDPOINT` and `STT_PROVIDER=azure` (or a language override) sends each Hausa, Yorùbá, Igbo or English recording to Microsoft's Azure LLM Speech service. The recording then leaves Nigeria for a European region, because the service has no African region. Only the audio and a language code go; no report id, device id or polling unit. Pidgin never goes. Microsoft's documentation, read on 4 Dec 2026, says the call stores no audio or transcript after it answers. The team has no key yet, so this path has never run against Azure: its tests mock the HTTP call.
- The triage model counts words. It suggests a category from a fixed list and a typical severity for that category, and stays silent when unsure: at the starting threshold it gave no suggestion for four in five synthetic test reports. It was trained and checked on synthetic text only.
- The AI's reason line is a fixed sentence per category. It does not explain which words led to the suggestion.
- With no language chosen, the service can tell Hausa, Yorùbá and English apart, and cannot recognise Igbo or Pidgin. The observer app always sends the observer's choice.
- A clip of silence gets no transcript. A clip of noise can get a few invented words from the speech model; the triage model then gives no suggestion.
- A report waiting to send sits on the phone in full, text and audio, until the server confirms it. A seized phone shows those reports. After confirmation the phone keeps the status and the server's answer only.
- A report the server refused stays on the phone, marked "Not sent", until the observer acts.
- Whoever holds an unlocked, enrolled phone can file signed reports until an admin revokes the device. The device list shows a fingerprint and no name, so the admin needs the fingerprint from the observer, or revokes by elimination.
- An invite link is a bearer credential for 24 hours. Whoever opens it first enrols their phone. Hand it over in person or by a private message.
- Coordinator accounts have a password and no second factor. Sign-in limits count per username and across the API, not per network address, until the proxy exists.
- Someone who knows a coordinator's username can keep that account locked for up to 15 minutes at a time by guessing.
- Rate limits and sign-in locks live in the memory of one API process. A restart clears them.
- Background sending needs a browser with Background Sync (Chrome on Android). On an iPhone the queue sends only while the app is open.
- If the browser refuses persistent storage, it may clear the device key and any waiting report under storage pressure. The app says so at setup.
- The observer app's interface is in English only so far.
- Not yet tested on a phone (1 Dec 2026): enrolment, signing and the offline queue ran in a desktop browser. The iPhone and Android checks of prompt 04 are booked for Tofa and Bunmi.
- Added 2 Dec 2026, with the audit log and receipts (prompt 05):
  - The tamper check is detection, not prevention. A person with database access can still change a report. The check then says which record differs and how. It does not say who changed it or why, and it rules on nothing.
  - The window before the first checkpoint: until a signed checkpoint has left the server (to a phone, or to a file the team publishes), a person who controls the database and rewrites the whole log leaves no trace. The server signs a checkpoint every 15 minutes by default. Publishing one outside the server is a manual step (`npm run checkpoint:export`), and nobody has made it a routine yet.
  - A person who holds both the database and the server signing key can rewrite the log and sign it again. Only a checkpoint or a receipt kept elsewhere exposes that.
  - Entries removed from the end of the log, after the latest checkpoint, show only when someone checks a receipt for one of them.
  - A phone trusts the first server key it sees and keeps it. A phone that first met a false server would trust the false key.
  - The log's entries are readable without sign-in, so that a receipt can be checked by its holder. They hold ids, hashes and times: no report text, no polling unit, and no link between a report and a device. The time each report arrived is visible to anyone who can reach the API.
  - A receipt proves that the server received an exact report at a time. It proves nothing about whether the report is true, and it does not show that a coordinator has read it.
  - Reports received before the audit log existed carry entries marked as backfilled, written on the day of the backfill. The log cannot vouch for what happened to them before that day.
  - The key file's permissions protect it on Linux. On the Windows development laptop the folder's own rights apply.
  - Receipts, checkpoints and the verify page ran in a desktop browser only (2 Dec 2026). No phone has scanned a receipt's QR code or checked a receipt offline yet.
- Added 2 Dec 2026, with the coordinator workflow (prompt 06):
  - The software decides nothing. The queue ranks, the rule links and the AI suggests; a coordinator confirms, corrects, merges or rejects each report. The one action no person triggers is audio deletion, and it runs only on a report a person has already reviewed.
  - A link between two reports is a hint to look. Two reports that agree prove nothing by themselves; several observers can be wrong together, and one observer could file twice.
  - The rule links reports only once both have a category. A report the AI gave no suggestion for links to nothing until a coordinator categorises it. In the walkthrough of 2 Dec the triage model gave no suggestion for three of four typed English reports.
  - Name masking catches a name that follows a title (Alhaji, Chief, Mr, Hon, Mallam, Oga and others, 79 in all) or a phrase such as "named" or "called". It misses a bare name ("Musa told voters to leave"), a name written in lower case, and a name the speech model misspelt. It masks only the English text. Read an export before sharing it. Recall is measured in prompt 07.
  - The tool publishes nothing. An export is a file a coordinator downloads; what happens to it next is the observer group's decision.
  - An unmasked export can name people. Only an admin can make one, and the log records that it was made.
  - A coordinator sees report text unmasked on the review desk, because the review needs it.
  - A review records which coordinator decided. Shared coordinator accounts defeat that.
  - The observer sees the kind of reason for a rejection, from a list of six, and never the coordinator's own words.
  - The phone learns about an outcome only when it is online and the app is open. On an iPhone nothing arrives in the background.
  - The status request cannot be replayed within one run of the API. A restart forgets the nonces, so a request captured in the 5 minutes before a restart could be replayed once after it. It reads statuses only.
  - Audio goes 24 hours after the first review by default. Until then the recording identifies its speaker. Audio of a report nobody reviews stays on the server.
  - The queue ranks the 5,000 most recent reports in the API's memory. A deployment with more needs ranking in the database.
  - Bunmi has not confirmed the category list (2 Dec 2026). The build uses `categories.json` as drafted.
  - The review desk and the phone's status ran in a desktop browser only (2 Dec 2026), at 390 and 1280 px, with a scripted walkthrough. No coordinator and no phone has used them yet.

## Draft material for sections 1 to 6

**DRAFT FOR BUNMI, 2 Dec 2026.** Claude Code prepared this section from facts already in the repo, so that the document's sections have material to start from. Nothing above it was changed. It needs Bunmi's judgement, wording and sign-off before any of it counts as the team's statement. Delete this note, and the words "draft", once she has made the text her own.

### For section 1: what each compliance box can point to

No box above is ticked. Each needs a person to check it. The evidence a checker can read:

| Box | Evidence in the repo | Still to check by a person |
| --- | --- | --- |
| No live or institutional system accessed or tested | The code calls its own API and its own model service only. No INEC endpoint, portal or dataset appears in code, tests or docs (`docs/RED_LINES.md`, general rule 2). Model weights and public test clips come from the Hugging Face model hub. | Read the list of outside addresses the code contacts (model hub, PyTorch and package indexes) and confirm none is an electoral system. |
| Only synthetic, public or authorised data | Polling units, training reports and demo reports are the organisers' fictional starter pack. The harness's own sets are synthetic. Speech models were scored on two public corpora under CC BY 4.0. `docs/THIRD_PARTY_LICENCES.md` lists each dataset. | The team's test set: confirm each volunteer's written consent and that no recording names a real person, party or polling unit. |
| Nonpartisan; no persuasion or microtargeting | Categories describe process events. Test data uses fictional parties. The party-swap test changed no output (`eval/results/neutrality.json`). No sentence from the public Pidgin news corpus, which names real politicians, is in the repo. | The red-line sweep before the repo goes public (prompt 09). |
| Human oversight for consequential decisions | A coordinator confirms, corrects, merges or rejects each report; nothing exports before review; no delete; each decision is logged (`docs/ARCHITECTURE.md`, section 5). | Watch a coordinator use the review desk. |

### For section 2: risk register, factual columns only

Likelihood and impact are judgements. They are left for Bunmi and Tofa to rate.

| Risk | Who could be harmed | Likelihood | Impact | Mitigation | Residual |
|---|---|---|---|---|---|
| False positive: the AI suggests a serious category for an ordinary report | The coordinator (time); a polling unit's officials, if a coordinator acted on the suggestion alone | to rate | to rate | The suggestion is a label beside the original text and audio. A coordinator decides. Low confidence gives no suggestion. | A hurried coordinator may confirm without reading. |
| False negative: a serious report gets a mild suggestion, or a wrong translation hides it | The observer and the voters the report concerns | to rate | to rate | Unreviewed reports all stay in the queue; a report with no suggestion ranks just under the top severity; the audio plays beside the transcript. | A serious report ranked low waits longer. Yorùbá translations, and Igbo translations of voice reports, are unreliable. |
| Bias against a language or group | Observers who report in Yorùbá or Igbo; speakers whose accent or dialect the models handle badly | to rate | to rate | Typed reports in each language; original text and audio kept; per-language numbers to be published with the weakest language named. | Accent, gender and age effects are not measured. The observer app's interface is in English only. |
| Privacy breach or re-identification of an observer | Observers | to rate | to rate | No name, phone number, email, position or network address stored; a device key and a single-use invite only; audio deleted after review; exports carry no device id. | A voice identifies its speaker until deletion. The coordinator knows who received each invite. A small polling unit narrows the field. |
| An unverified accusation against a named person leaves the system | The named person | to rate | to rate | The tool publishes nothing. Exports hold reviewed reports only and mask names by default; an unmasked export is admin-only and logged. | Masking misses a name with no title before it (`eval/results/masking.json`). What happens to an export after download is the observer group's decision. |
| Misuse by bad actors: false reports, a stolen phone, a stolen coordinator password | Observers, officials, the observer group's credibility | to rate | to rate | Invite-only enrolment, device signatures, revocation, sign-in locks, role checks, an audit log of each action. | A signature proves origin, not truth. No second factor for coordinators. An admin could enrol a phone of their own. |
| Adversarial manipulation: instructions hidden in a report, a crafted audio file | The coordinator, the queue's order | to rate | to rate | The triage model counts words and writes no text; outputs come from a fixed list; injection strings changed nothing in tests (`eval/results/robustness_text.json`); media limits and a locked-down decoder. | Word choice can tilt a word-counting model. No outside security test. |
| Over-reliance by users | Everyone the reports concern | to rate | to rate | Labels ("Machine translation", "Needs manual review"), confidence shown, the reason line, corroboration shown as a hint only. | No coordinator has used the desk under time pressure yet. |
| Tampering by an insider with database access | Observers, and anyone relying on the evidence | to rate | to rate | Signed payloads, a hash-chained log, receipts on phones, signed checkpoints, a tamper check on a schedule. | Detection, not prevention. A rewrite before the first checkpoint leaves the server goes unseen. |

### For section 3: privacy and data protection, the facts

- **Personal data held.** Voice audio (until deleted after review). Report text, which can name a person. A coordinator's username and password hash. Nothing else: no observer name, phone number, email, position, network address or user agent, and a test pins the database's column list.
- **Minimisation.** The observer picks a polling unit from a list; the app asks for no location permission. A device row holds a public key and timestamps and no link to the invite that enrolled it.
- **Retention and deletion.** Audio goes 24 hours after the first review by default (`AUDIO_RETENTION_HOURS`), and the deletion is logged. The phone deletes a report's text and audio once the server confirms it. Reports and the audit log stay for the life of a deployment; there is no delete.
- **Access controls.** Two roles. Coordinators review and make masked exports. Admins also issue invites, revoke devices and make unmasked exports. Sessions end after 30 idle minutes.
- **Where processing happens.** On the team's own machine. By default, no hosted model or API receives speech or text. The optional Azure speech provider (off by default, described in the notes above) is the one exception.
- **For Bunmi and the legal mentor to settle:** the lawful basis, the consent wording for observers and for test-set volunteers, and who the data controller would be in a pilot (the team's list of questions for the mentors, which is not published).

### For section 4: limits found since the notes above (prompts 07 and 08)

- Per-language accuracy on the team's own test set is a first reading only: seven recorded clips, two or three per language, in Hausa, Yorùbá and Igbo, with references that no native speaker has checked (measured 14 Dec 2026). Yorùbá is the weakest language for speech. Every other speech number comes from public read speech (`docs/EVALUATION_REPORT.md`).
- On public clips, noise and a low bitrate both raised the speech error rate in every language (`eval/results/robustness_audio.json`).
- Name masking on synthetic cases: no false alarm after the prompt 07 fix, and bare and lower-case names missed by design (`eval/results/masking.json`).
- The demo data that `docker compose up` creates is filed by a throwaway device that the demo admin enrolled for itself. Its sentences come from the organisers' synthetic set, which the triage model trained on, so its suggestions on them show the flow and say nothing about accuracy.
- In Docker on a laptop, every browser reaches nginx from one address, so the per-address rate limits act as one shared limit there.
- A report filed while the model service cannot be reached waits and is processed once the service answers. Nothing on the dashboard says the service is down; the report reads "With the AI" until then. A report the service fails on three times ends as "The AI check failed", and the coordinator categorises it by hand.
- The dashboard's session cookie is marked `Secure`. Chrome, Edge and Firefox accept it on `http://localhost`; Safari does not, so the dashboard on a laptop needs one of the first three.
- `pip-audit` on 2 Dec 2026 reported the build tool `setuptools` in the development Python environment and could not audit the GPU build of PyTorch (`docs/SECURITY.md`, section 14).
- No second factor for coordinator sign-in (S2.8 was a stretch item and was not built).
- A CI workflow that runs the tests, the audits and a secrets scan on each push is written and has not yet run. Until it has, they run by hand.
- The GPU container setup builds and has not been run end to end. The GPU models run in the development setup.
- Tofa has not yet reviewed the AI-written code or run the hand checks; each entry in `docs/AI_ASSISTANCE_LOG.md` reads PENDING on 2 Dec 2026.

### For section 4: limits found on the team's first clips (6 Dec 2026)

Eight natural-speech recordings (three Yorùbá, two Hausa, three Igbo), local models, GPU mode. The references are unverified drafts. Detail: `docs/MODEL_CARD.md`, "First run on the team's clips".

- Natural speech is far harder than the public read speech. Word error rate per clip ran from 47% to 95%. Hausa was the best (47% and 58%), Yorùbá and Igbo the worst.
- The transcript of a voice report has no punctuation, joins words and spells by ear. A coordinator who reads the language can often follow it. The translator cannot.
- No clip got a usable category, and one Hausa clip would have had a usable translation. On six clips the translation was withheld and the dashboard says so. On one Igbo clip untranslated Igbo was shown as the English translation: the echo check missed it by a small margin. Fixed on 6 Dec: an output that is 40% or more source words is now withheld.
- A withheld translation cost 14 to 20 seconds per report on the GPU, because the translator ran to its length limit before the check rejected it. Fixed on 6 Dec: the translator works on pieces of 25 words or fewer and may not repeat a run, and the same clips now take about 5 seconds.
- The loop check rejected a sound translation when the speaker repeated one phrase three times. After the fix that clip passes; the check itself is unchanged, so the same can happen again.
- After the fix, a passing translation can still hold an invented sentence: one of the two Hausa clips ends in one. A translation of a voice report is a hint, never a record.
- A report that mixes much English into Hausa, Yorùbá or Igbo is now more likely to have its translation withheld, because the English words count as untranslated.
- The triage baseline, trained on synthetic written reports, scored a sound translation of a natural Hausa report at about half its threshold. It abstains on natural speech far more often than on the synthetic set.
- The optional Azure speech provider has never run against Azure. Whether it does better on these clips is unknown. `npm run stt:bench` exists to measure it once the team has a key.

### For section 5: conditions for further testing, as a list to choose from

Written authorisation for any pilot; an independent security review; a data-protection review under the NDPA 2023; native-speaker review of each language's labels and of sample transcripts and translations; a test set large enough per language to narrow the intervals; field recordings from accredited observers on their own phones and networks; coordinators timing real queues; a partner observer group's sign-off on the category list.

### For section 6

The statement and the signature are the team's to give. The README already says: prototype, fictional data, not approved for operational electoral deployment.
