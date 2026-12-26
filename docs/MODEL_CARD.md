# Model / System Card: Plain Sight

Organisers' template (`docs/05_templates/MODEL_CARD.md`, CC BY 4.0, Rise Networks), copied at commit `47ea94a`. Owner: Tofa. Written on 2 Dec 2026, last updated on 24 Dec 2026. The evaluation table is generated; every other number in this card names the file it comes from.

Two limits apply throughout. First, the team's own test set is a smoke test of seven recorded clips (two or three per language, in Hausa, Yorùbá and Igbo), so its per-language numbers are a first reading; Yorùbá is the weakest language for speech. More clips, a native speaker's check of the references and a second labeller: Not run. The team had no participants and recruits none before submission. Second, Tofa ruled on 24 Dec 2026 that the speech models stay as they are for the submission; he has not signed off the other model choices (`docs/AI_ASSISTANCE_LOG.md`).

## Summary

Plain Sight is a pipeline, not one model. It takes an election observer's spoken or typed report in Hausa, Yorùbá, Igbo, Nigerian Pidgin or English and prepares it for a human coordinator:

1. **Speech to text**: one open speech model per language.
2. **Translation to English**: for Hausa, Yorùbá and Igbo. Pidgin and English pass through.
3. **Triage**: a suggested category from a fixed list of seven, a typical severity from 0 to 4, a confidence score and a fixed reason line. The model is TF-IDF with logistic regression, the organisers' baseline design.
4. **Rules, with no model**: queue ranking, corroboration links between reports, and name masking in exports.

| | |
| --- | --- |
| Version | Service 0.1.0. Each stored output carries the id and version of each model that produced it. |
| Date | 2 Dec 2026; updated 24 Dec 2026 |
| Authors | Team Farinu: Tofarati Farinu, Bunmi Farinu. Built with Claude Code (`docs/AI_ASSISTANCE_LOG.md`). |
| Where it runs | On the machine that runs the stack: the team's laptop, or the hosted demo's machine on the hackathon's Azure, which has no GPU and runs the CPU models. No report, audio or text goes to a hosted model or API. |
| Models in use | The tables under "Speech models" and "Translation and triage models" below, each with a pinned revision and a licence. |

## Intended use

**Users.** A coordinator at an accredited observer group, who reads each report and decides on it. The observer who files the report sees none of the AI's output.

**Tasks.** Give the coordinator a transcript, an English rendering and a first sort, so the reports that may need attention come up first. Every output is a suggestion beside the original text and audio.

**Out of scope.** The system must not be used to:

- declare, predict or tabulate results;
- rule on fraud, name a wrongdoer or sanction anyone;
- identify, locate or profile an observer or a voter (it has no speaker identification and stores no identity);
- take reports from the public, or publish any report;
- persuade, target or campaign;
- act on a report without a coordinator's decision;
- serve any language or domain other than the five languages and election-day process reports it was built for.

It is a prototype. It is not approved for operational electoral deployment.

## Training and data

Full detail per dataset: `docs/DATASHEET.md`. Licences: `docs/THIRD_PARTY_LICENCES.md`.

- **What the team trained.** One model only: the triage classifier. It trains at start-up, in seconds, on the organisers' 400 synthetic incident reports (CC BY 4.0, English, all fictional) and 140 synthetic paraphrases in English and Pidgin written for this project (`services/ai/plainsight_ai/triage/data/paraphrases.csv`). All of it is synthetic. None of it is real observer speech or text.
- **What the team did not train.** The speech and translation models are other people's open models, used as published at pinned revisions. Their training data is described, as far as it could be checked, in the tables below. For Whisper and MADLAD-400 their authors do not itemise the sources.
- **Tuning data.** A synthetic dev set of 68 reports (`eval/triage/devset.csv`) chose the triage model and the starting threshold.
- **Test data.** The team's multilingual test set (`data/testset`) is held out from all of the above. It holds seven recorded clips and gets no more before the submission: two Hausa, three Yorùbá and two Igbo. The public repository withholds their reference text because the speakers did not consent to publication. Public clips from FLEURS and the Nigerian Pidgin ASR corpus scored the speech models; the team trained and tuned nothing on them, and none of their audio or sentences is in the repo.
- **Known gaps.** No real observer reports. No Nigerian-accented English test data that passed the licence rule. No spontaneous speech. No Hausa, Yorùbá or Igbo text in the triage training data: the triage model classifies those reports from their machine translation.

## Evaluation

Generated from `eval/results/*.json` by `python eval/run_all.py`. Do not edit the table by hand; `docs/EVALUATION_REPORT.md` holds the intervals and the method.

<!-- BEGIN GENERATED: model_card_evaluation -->
| Slice (language/region/group) | n | Precision | Recall | F1 | Notes |
| --- | --- | --- | --- | --- | --- |
| Triage, All | 7 | n/a | 0% (0 to 35) | 0.66 (0.30 to 1.00) | Precision: right when suggested. Recall column: share suggested. F1: macro, first choice. |
| Triage, Hausa | 2 | n/a | 0% (0 to 66) | 1.00 (1.00 to 1.00) | Precision: right when suggested. Recall column: share suggested. F1: macro, first choice. |
| Triage, Yorùbá | 3 | n/a | 0% (0 to 56) | 0.56 (0.00 to 1.00) | Precision: right when suggested. Recall column: share suggested. F1: macro, first choice. |
| Triage, Igbo | 2 | n/a | 0% (0 to 66) | 0.50 (0.00 to 1.00) | Precision: right when suggested. Recall column: share suggested. F1: macro, first choice. |
| Triage, Pidgin | 0 | n/a | n/a | n/a | Precision: right when suggested. Recall column: share suggested. F1: macro, first choice. |
| Triage, English | 0 | n/a | n/a | n/a | Precision: right when suggested. Recall column: share suggested. F1: macro, first choice. |
| Speech, Hausa, recorded | 2 |  |  |  | WER 53% (47 to 58) |
| Speech, Yorùbá, recorded | 3 |  |  |  | WER 84% (74 to 95) |
| Speech, Igbo, recorded | 2 |  |  |  | WER 74% (69 to 91) |
| Name masking, synthetic | 56 | 100.0% (94.2 to 100.0) | 83% (71 to 93) | 0.91 | Word level. The rules miss bare and lower-case names by design. |
| Party swap, synthetic | 960 |  |  |  | Outputs changed: 0.0% (0.0 to 0.4). Largest confidence shift 0.013. |
| Injected instructions, synthetic | 448 |  |  |  | Held 100.0% (99.2 to 100.0); followed 0. |
<!-- END GENERATED: model_card_evaluation -->

**How to read the table.** The triage and speech rows come from the team's test set: two or three clips per language, which makes them a smoke test, with references that no native speaker has checked. The triage model suggested a category on none of the seven clips, so the precision column is empty. The harness measures the other rows on synthetic text written for it, so they show that a rule or a property holds on those cases, not how the system does on real reports.

- **Test set construction.** Planned: 25 reports per language, voice and typed, plain, paraphrased and code-switched, labelled by two people apart (`data/testset/README.md`). Done: seven voice clips, labelled once by an AI tool. The rest: Not run. The team had no participants and recruits none before submission.
- **What the missing checks mean for the numbers.** A wrong reference or label moves a score up or down, and with two or three clips per language one clip moves triage accuracy by 33 to 50 points. No translation has a human rating. No number here covers Pidgin or English on the team's own recordings.
- **Leakage.** Before any suite runs, the harness compares each test text and clip with the training data, the tuning data and the prompt examples, and stops on a copy or a near copy (`eval/harness/leakage.py`).
- **Intervals.** Each rate carries a 95% interval in `docs/EVALUATION_REPORT.md`.
- **Baseline.** The shipped triage model is the organisers' baseline design with extra synthetic training text. The triage suite scores both on the same test-set inputs (`docs/EVALUATION_REPORT.md`, triage section).
- **Speech on public clips.** `eval/bakeoff/RESULTS.md` has the error rate per model and language on public read speech, and `eval/results/robustness_audio.json` the same under noise and low bitrate. Yorùbá had the highest error rate of the five and English the lowest. Treat each as an upper bound on quality: the clips are read speech, and the Pidgin model trained on the corpus its test clips come from.

## Error analysis

The failures seen so far, on synthetic and public data. `eval/results/failures.md` lists the worst cases per suite.

| Failure | What happens | Who bears it | What limits the harm |
| --- | --- | --- | --- |
| The speech model mishears, most often in Yorùbá and Igbo | A wrong or garbled transcript, and then a wrong translation | The coordinator, who may misread a report; the observer, whose report may be ranked low | The audio plays beside the transcript until the API deletes it after review. The coordinator corrects. |
| The translator mistranslates a sentence, most often Yorùbá, and Igbo from speech | A fluent English sentence that says something else | As above. This is the most dangerous error, because it looks right. | The dashboard labels each translation "Machine translation", with the original beside it. A coordinator who does not read the language should not act on it alone. |
| Triage suggests the wrong category (a false positive for that category) | A report is ranked too high or too low | The coordinator's time; an observer whose serious report waits longer | The suggestion is a starting point. Unreviewed reports all stay in the queue, and nothing is dropped. |
| Triage abstains | No suggestion; the report ranks just under the top severity | The coordinator, who categorises by hand | By design: an abstention is safer than a guess. On the synthetic dev set the model abstained far more often than it suggested (`eval/triage/RESULTS.md`). |
| Noise or silence | Silence gets no transcript. Noise can get a few invented words. | The coordinator | Triage then abstains, and the audio is there to play. |
| Name masking misses a name | A personal name stays in an export | The named person | Masking is on by default, exports hold reviewed reports only, and the coordinator must read an export before sharing it. Bare and lower-case names are missed by design (the table above). |

No error analysis on real observer reports exists yet.

## Fairness and bias

- **Languages are not served equally.** On public clips the speech error rate differs widely between languages, and translation quality drops from Hausa to Igbo to Yorùbá (`eval/bakeoff/RESULTS.md`, `eval/translation/RESULTS.md`). An observer who reports in Yorùbá gets a worse transcript and a worse translation than one who reports in English, and so a less reliable first sort.
- **Pidgin** is not translated. The triage model reads it directly; it saw synthetic Pidgin paraphrases in training, written by one author. A native speaker's review of those lines: Not run. The team had no participants and recruits none before submission.
- **Accent, gender, age.** Not measured. The public English clips are American-accented. Nothing is known yet about how the models do on Nigerian-accented English, on older speakers or by gender.
- **Party neutrality.** Swapping one fictional party name for another changed no category, severity or abstention on the synthetic reports (the table above). Real party names were never used, in training or in tests.
- **Dialects** within each language: not tested.
- **Mitigations.** Typed reports work in each language. The original text and audio stay beside every AI output. A coordinator decides. The per-language tables name the weakest language (`docs/EVALUATION_REPORT.md`): Yorùbá for speech, on a test set of two or three clips per language.

## Uncertainty and abstention

- **Confidence** is the classifier's probability for its first choice. It is not calibrated on real reports.
- **Threshold.** Below 0.6 (`TRIAGE_CONFIDENCE_THRESHOLD`) the service gives no category and no severity, and the dashboard shows "Needs manual review". An empty transcript or a category outside the fixed list also gives no suggestion.
- **Low but passing confidence.** A suggestion under 0.75 moves up the queue within its severity, so a person sees doubtful suggestions early.
- **Speech and translation** carry no confidence score a coordinator can use. The label "Machine translation" and the original beside it stand in for one.
- Both thresholds are starting values chosen on synthetic data.

## Human oversight

- A coordinator confirms, corrects, merges or rejects each report. A confirmation accepts the AI's suggestion as it stands; a correction stores the AI's value beside the human's.
- The API exports nothing until a person has reviewed it. No report can be deleted; a rejection needs a reason.
- Each decision is a row in an append-only table and an entry in the hash-chained audit log. The log holds a hash of the decision, never its content.
- An admin handles a disputed report or a compromised phone (revocation).
- The one automatic action is audio deletion, and it runs only on a report a person has already reviewed.
- `docs/ARCHITECTURE.md`, section 5, lists each oversight point and what happens when no human is available.

## Ethical and legal considerations

- **Nonpartisan.** Categories describe process events. Test data uses fictional parties. The party-swap test guards the triage model.
- **Data protection (NDPA 2023).** A voice recording is personal data. The system stores no observer name, phone number, email, position or network address; the API deletes audio after review and logs the deletion; exports mask names by default. Lawful basis and consent wording are not settled. The test-set speakers agreed verbally to evaluation by the team only, and no written record exists. The team meant to ask a legal mentor, and none had been assigned by 24 Dec 2026, so a pilot needs its own legal review.
- **Electoral law.** The system declares nothing, rules on nothing and publishes nothing. It touches no INEC system and no real electoral data. Any pilot needs separate written authorisation.
- **Misuse.** A false report signed by an enrolled device is still false: a signature proves origin and integrity, not truth. Corroboration links are hints, since several reports can be wrong together. An unmasked export can name people, so only an admin can make one, and the log records it.
- **Model licences.** Each shipped model and its checked training data carry a licence that allows this use; several stronger candidates were left out because their licence chain could not be verified (`eval/bakeoff/CANDIDATES.md`).

## Maintenance

- **Monitoring.** None in production, because there is no production. Each stored output carries its model ids and versions, so a later audit can tell which model said what. The review table keeps the AI's value beside the coordinator's, which gives an agreement rate once coordinators use it.
- **Retraining.** The triage model retrains at each start from text in the repo; its version carries a hash of that text. No retraining on real reports is planned or permitted without consent and a new datasheet.
- **Updating a model.** Change the pinned revision in `services/ai/plainsight_ai`, re-run the bake-off or the harness, and record the decision in `docs/ARCHITECTURE.md`, section 9.
- **Issues.** The repository's issue tracker, once the repository is public.
- **Excluded models.** NLLB-200 (non-commercial licence), and those listed under "Speech models" below.

## Speech models (bake-off, 30 Nov to 1 Dec 2026)

Numbers: `eval/bakeoff/RESULTS.md`, which the bake-off script generates. Licence checks: `eval/bakeoff/CANDIDATES.md`. This card repeats none of the bake-off's scores.

| Language | Model | Hub id and revision | Weights licence | Training data, as far as checked |
| --- | --- | --- | --- | --- |
| Hausa, Yorùbá, Igbo | Meta Omnilingual ASR, CTC 1B | `hf-audio/omniasr-ctc-1b-v2` at `9e5b822cfca5bdbb03d8a0d42ff736189e15f5b2` | Apache-2.0 | Meta's Omnilingual ASR Corpus is CC-BY-4.0. The full training mix is not verified. |
| Nigerian Pidgin | whisper-pidgin-v1 (LoRA adapter) on Whisper large-v3-turbo | `michaelodafe/whisper-pidgin-v1` at `a27e168161a2d6f12bb3e71ad9eafcd37067872b` | MIT | Nigerian Pidgin ASR corpus 1.0 and the author's combined set, both tagged CC-BY-4.0 |
| English | Whisper large-v3-turbo | `openai/whisper-large-v3-turbo` at `41f01f3fe87f28c78e2fbf8b568835947dd65ed9` | MIT | Not itemised by OpenAI |

- **Excluded on licence:** SBPN base and large (CC-BY-NC-SA-4.0); CLEAR Global w2v-BERT models for Yorùbá and Igbo (trained on non-commercial NaijaVoices) and for Hausa (training-data terms gated and unreadable); NaijaVox 2.0 and KhayaAI w2v-bert-pcm (training-data sources not verified).
- **Excluded on size:** Omnilingual ASR at 3B and 7B.
- **Measured and not shipped: Omnilingual ASR LLM 1B v2** (`hf-audio/omniasr-llm-1b-v2` at `c1cfc34cf1a3`, Apache-2.0), scored on 22 Dec 2026. **Reason: it needs a GPU, and the hosted demo has none.** Tofa decided on 24 Dec 2026 that the service does not switch. Its adapter (`services/ai/plainsight_ai/asr/llm.py`) serves the bake-off only.

  | Word error rate (character error rate) | CTC 1B, in use | LLM 1B v2 |
  | --- | --- | --- |
  | Hausa, 100 public clips | 30.6% (10.7%) | 34.0% (17.3%) |
  | Yorùbá, 100 public clips | 54.3% (17.8%) | 51.9% (20.5%) |
  | Igbo, 100 public clips | 47.5% (15.0%) | 35.1% (14.1%) |
  | Hausa, 2 clips of the team | 52.7% (17.9%) | 29.0% (11.7%) |
  | Yorùbá, 3 clips of the team | 84.5% (43.8%) | 63.4% (30.8%) |
  | Igbo, 2 clips of the team | 74.2% (30.0%) | 45.8% (20.3%) |

  - Source: `eval/bakeoff/RESULTS.md`, sections 2 and 8, with the intervals. On public clips the two models separate on word error rate for Igbo only. On the team's clips the LLM makes fewer errors on every clip, and those are seven clips with unchecked references.
  - **Memory on a GPU:** 4.6 GB for the model alone, against 2.1 GB for CTC 1B. With every model of the service loaded at full size the card needed 8.8 GB, more than the laptop's 8 GB. Taking turns with the translator brought the peak to 6.8 GB, with 10.7 GB of RAM. That is a measurement, not service code.
  - **On a processor alone:** 10.4 GB at the peak and 34.8 s per clip on average, 2.2 times the length of the audio (nine public clips, four threads of the development laptop). The hosted demo has four vCPUs and 16 GB for the whole stack. It was not tried there.
  - The memory and timing figures in the last two points come from `docs/AI_ASSISTANCE_LOG.md`, 22 Dec 2026.
- **Not run:** Omnilingual ASR LLM 300M. Tofa kept its 6.55 GB download off a metered connection.
- **The headline scores predate a change in the service.** The run of 30 Nov gave the CTC models windows of 30 s. Since early December the service cuts recordings at pauses into pieces of 15 s or less, because the 1B model fails on natural speech past about 20 s. On 100 public clips per language, the word error rate with that cutting is 30.6% (27.1 to 34.7) for Hausa, 54.3% (50.3 to 58.8) for Yorùbá and 47.5% (43.7 to 51.4) for Igbo; with 30 s windows it was 25.4%, 54.2% and 45.0%. Clips of 15 s or less score the same either way. On the team's seven natural-speech clips the cutting helps: Hausa falls from 79.3% to 52.7%, Yorùbá from 97.1% to 84.5% and Igbo from 83.9% to 74.2%. `RESULTS.md` holds the run with the cutting (22 Dec 2026); the 30 s figures for the team's clips come from a side check that day and are not stored there.
- **Limits to carry into the final card:** scores come from public read speech, not observer reports; English was American-accented; the Pidgin model trained on the same corpus its test clips come from; the team's own clips are few (two or three per language) and are voice notes, not recordings made through the app; Yorùbá output often lacks correct tone marks.
- **Weight files:** each loads from `safetensors` at a pinned commit with `trust_remote_code` off. `RESULTS.md`, section 7, lists a SHA-256 per file.

### Transcription providers (4 to 6 Dec 2026)

The API reaches speech-to-text through one interface (`apps/api/src/services/stt`). Two providers exist.

| Provider | What it is | When it runs | Confidence score |
| --- | --- | --- | --- |
| `local` (default) | The models in the table above, in the project's model service | Always, unless a setting names another provider. It also takes over when another provider fails on a clip. | None |
| `azure` | Azure LLM Speech, fast transcription API version `2025-10-15`, a hosted proprietary model | Only with `AZURE_SPEECH_KEY` and `AZURE_SPEECH_ENDPOINT` set and `STT_PROVIDER` or a language override naming it. Hausa, Yorùbá, Igbo and English. Never Pidgin. | None: the API returns 0 |

- Azure ran live once, on 22 Dec 2026, as a test: 300 public FLEURS clips, from a resource in North Europe that was deleted the same day. Word error rate: Hausa 31.9%, Yorùbá 83.4%, Igbo 54.7% (`eval/stt-bench/README.md`). None of the team's clips went to it. It is behind the local model on Yorùbá and Igbo, and no deployment uses it. The provider's own tests mock the HTTP call.
- With Azure on, the recording leaves Nigeria for a European region (`docs/SAFETY_AND_LIMITATIONS.md`).
- `npm run stt:bench` scores each configured provider on local clips with the bake-off's normalisation and error rates (`eval/stt-bench/README.md`).

### First run on the team's clips (6 Dec 2026)

Eight natural-speech recordings from `data/testset` (three Yorùbá, two Hausa, three Igbo; 14 to 53 seconds), through the local models in GPU mode, run by hand and outside the harness. The references are drafts that no native speaker has checked, and labels are provisional. Read these as a first reading.

| Clip | Word error rate | With all marks folded | Character error rate, marks folded, no spaces | Transcript length against reference |
| --- | --- | --- | --- | --- |
| `yo-001` | 85% | 72% | 31% | 82% |
| `yo-002` | 95% | 84% | 35% | 80% |
| `yo-003` | 74% | 57% | 18% | 90% |
| `ha-001` | 47% | 41% | 9% | 97% |
| `ha-002` | 58% | 53% | 19% | 105% |
| `ig-001` | 91% | 91% | 28% | 82% |
| `ig-002` | 80% | 78% | 36% | 91% |
| `ig-003` | 69% | 68% | 27% | 88% |

"Marks folded" removes every diacritic, folds Hausa hooked letters and drops apostrophes on both sides. Lengths count characters.

- **Speech.** Most of the error is the model's. It hears most of the speech (80% to 105% of the reference's characters) and joins words and spells by ear, so one slip costs two or three word errors. The transcript drops speech on the noisy clip `yo-002`, on `yo-001` and on `ig-001`. On code-switched clips it writes English words in the local-language alphabet.
- **Scoring.** Tone marks explain 11 to 17 points of word error on the Yorùbá clips: the references carry them and the model seldom writes them. Hooked letters and apostrophes explain 5 to 6 points on Hausa, in both directions: one reference has them and the model does not, the other reference lacks them and the model writes them. The scorer had a toneless form for Yorùbá and no fold for hooked letters on that day; since 22 Dec 2026 it has a marks-folded form for Hausa too.
- **References.** `ig-002` is fragmentary, so its score is the least reliable.
- **Translation.** The speech model writes no punctuation, so the translator received each transcript as one sentence of 19 to 160 words. On five clips MADLAD-400 repeated one phrase to its 256-token limit, which took 14 to 20 seconds; on four of those the output was rows of invented dates. The loop check withheld all five. It also withheld one sound Hausa translation, because the speaker repeats a plea three times. On two Igbo clips the model handed the Igbo back: the echo check dropped one, and one passed as a "translation" with 95% of its words unchanged, just under the echo check's line.
- **Triage.** It abstained on all eight: six because the translation was withheld, two because it read Igbo. On the sound Hausa translation the baseline scored 0.27 to 0.33 against a threshold of 0.6, so a better translation alone would not have produced a category.
- **Fixed the same day.** The translator now cuts a sentence of more than 25 words into even pieces and forbids a repeated three-token run, and a new check withholds an output in which 40% or more of the words are source words. Pieces alone were not enough: the Yorùbá and Igbo outputs then passed the old checks while 44% to 78% of their words were untranslated and the translator had invented some sentences. On the same eight transcripts after the fix: both Hausa clips get a translation, the service withholds the three Yorùbá and two of the Igbo clips as untranslated and drops one Igbo clip as an echo, and each takes about 5 seconds. The list above describes the run before the fix.
- **Still open after the fix.** One of the two Hausa translations ends in a sentence the model invented, and no check catches it. A cut can fall in the middle of a sentence. A report with much English in it is withheld more often. Triage still abstains on all eight.
- **What the fix cost.** The translation comparison on public sentences was rerun after it (`eval/translation/RESULTS.md`). chrF++ on typed text fell by 2 points in Hausa and 3 in Igbo and held in Yorùbá. On speech transcripts it fell by 2 points in Hausa and rose by about 1 in Igbo and Yorùbá. The intervals before and after overlap.
- **Checked on audio.** The eight recordings went through the running service after the fix: two Hausa translations, five withheld as untranslated, one echo, 5 to 8 seconds per report end to end against about 22 before.
- **`ig-002` left the set** after this run: the speaker refers to a real office, and `data/testset/README.md` asks for no real official.

## Translation and triage models (prompt 03, 1 Dec 2026)

Numbers: `eval/translation/RESULTS.md` and `eval/triage/RESULTS.md`. The pins live in `services/ai/plainsight_ai/translate/hf.py`, `triage/llm.py` and `service.py`.

| Stage | Model | Id and version | Licence | Status |
| --- | --- | --- | --- | --- |
| Translation, Hausa, Yorùbá and Igbo to English | MADLAD-400 3B, quantised to 4-bit on load | `google/madlad400-3b-mt` at `fa184c675da0b5c9e1c8694fccd4e12e2d422094` | Apache-2.0 | In use (GPU mode) |
| Translation, the same, CPU mode | M2M100 418M | `facebook/m2m100_418M` at `ae6407352f7f86e328c0f0678d466fc4246e78b3` | MIT | In use on a machine with no GPU. Far weaker. |
| Translation, Pidgin | None | n/a | n/a | Pidgin passes through untranslated |
| Triage (category and severity) | TF-IDF with logistic regression, trained at start-up | `plainsight/tfidf-logreg-baseline`, version `sklearn-<version>+data.<hash of the training sentences>` | Ours (Apache-2.0 repo); scikit-learn is BSD-3-Clause | In use |
| Triage, compared and switched off | Qwen2.5 0.5B and 1.5B Instruct | `Qwen/Qwen2.5-0.5B-Instruct` at `7ae557604adf67be50417f59c2c2f167def9a775`; `Qwen/Qwen2.5-1.5B-Instruct` at `989aa7980e4cf806f80c7fef2b1adb7bc71aa306` | Apache-2.0 | Not in use |
| Translation, compared and not used | OPUS-MT | `Helsinki-NLP/opus-mt-ha-en`, `-yo-en`, `-ig-en` | Apache-2.0 | Not in use: training-data licence not verified |

- **Translation quality differs by language and by input.** MADLAD-400 on FLEURS sentences, chrF++ out of 100, clean text then speech transcript: Hausa 51 and 39, Igbo 47 and 29, Yorùbá 31 and 24 (rerun on 6 Dec 2026 after the change to the translator; before it, 54 and 41, 50 and 28, 31 and 23). Hausa is usable. A coordinator must not rely on a Yorùbá translation, or on an Igbo translation of a voice report. The dashboard labels each one "Machine translation" and keeps the original beside it. M2M100 scored 13 to 29.
- **MADLAD-400 training data:** web-crawled text described in the MADLAD-400 paper; Google publishes the model under Apache-2.0. We did not itemise the sources.
- **4-bit loading:** bitsandbytes (MIT). The scores above come from the 4-bit model as the service loads it.
- **Triage training data:** the organisers' 400 synthetic incident reports (CC BY 4.0) and 140 synthetic paraphrases in English and Pidgin written for this project (`services/ai/plainsight_ai/triage/data/paraphrases.csv`). Nothing from `data/testset`.
- **Triage on the dev set:** first choice right on 79% of 56 synthetic reports (95% interval 68% to 89%). At the starting threshold of 0.6 it suggested on 20% of them and each suggestion was right. The dev set is synthetic and written by the same author as the paraphrases, so these numbers flatter the model. Source: `eval/triage/RESULTS.md`. The team's test set gives a first reading on seven clips (the evaluation table above): no suggestion on any of them at this threshold.
- **Severity** from the baseline is the category's typical severity. The starter data gives no signal to learn severity from.
- **Reason line:** built by the service from the category's description. No model writes free text.
- **Abstention:** confidence under the threshold, an empty transcript, or a category outside the list gives no suggestion, and the dashboard shows "Needs manual review".
- **Prompt injection:** the baseline counts words and cannot follow an instruction; all six injected dev reports kept their label. Both LLMs followed injected text in some cases, one reason they are off.
- **CPU mode** (a machine with no GPU): Omnilingual ASR CTC 300M for Hausa, Yorùbá and Igbo, Whisper large-v3-turbo for English and Pidgin, M2M100 418M for translation, the same triage model. Slower and less accurate. Timed on the development laptop with the GPU switched off (`eval/results/performance_cpu.json`), and not on a machine without one, apart from two synthetic English clips of 9.5 s on the hosted demo, which took 11.8 and 12.0 s in the AI step (22 Dec 2026).
- **Safetensors:** MADLAD-400 ships its own. M2M100's main branch holds none; its pinned commit is the model hub's own conversion pull request.

## Queue ranking, corroboration and name masking (prompt 06, 2 Dec 2026)

None of the three is a trained model. Each is a fixed rule in code, so a judge can read it and a test pins it.

**Queue ranking** (`rankOf` in `packages/shared/src/review.ts`). The order in which a coordinator sees reports. It decides nothing about a report.

1. Reports nobody has reviewed come first.
2. The AI's suggested severity, highest first. A report with no suggestion (the AI abstained, failed or has not run) sits just under severity 4: nobody knows yet how serious it is.
3. Within one severity, a suggestion with confidence under 0.75 comes first, so doubtful suggestions get a person's eyes early.
4. Then the number of linked reports, most first.
5. Then the longest wait first.

Each row shows its reason in words ("Severity 4, 2 linked reports"). The 0.75 threshold is a starting value. Nobody has checked it against confidence scores on the team's test set, which is too small for that (seven clips) and stays at that size.

**Corroboration** (`linkedReports`, same file). Two reports link when they share a polling unit and a category, and their capture times lie within 60 minutes of each other, edges included (`CORROBORATION_WINDOW_MINUTES`). The category is the coordinator's once reviewed, the AI's before. A rejected report links to nothing. The link raises a report in the queue and shows on the review desk. The software merges nothing; agreement between reports proves nothing by itself.

**Name masking** (`maskNames` in `apps/api/src/services/masking.ts`). A pattern list, with no model and no training data. The function replaces a capitalised name of one to three words with `[name]` when it follows a title from a list of 79 (Alhaji, Chief, Mr, Mrs, Dr, Hon, Mallam, Oga, Igwe, Sarki and others) or a phrase that introduces a name ("named", "called", "known as", "name na", "wey dem dey call"). Acronyms (INEC, BVAS) and unit codes (`SIM-00129`) stay. It runs on the English text of an export.

- Known misses: a bare name with no title, a name in lower case, a name split by the speech model. The tests record both misses as limits.
- No named-entity model was added. Both its own licence and its training data's licence would need verifying, and no search for one was made in this prompt. The pattern list carries no licence risk.
- Office words after a title ("Chief Electoral Officer", "Chief Justice") have been skipped since prompt 07; the function still masks a name after the office. The evaluation's synthetic cases found the false alarm that led to this, so those cases no longer count as unseen for it.
- Recall and precision on synthetic cases with fictional names: the evaluation table above. On the team's test set: no clip names a person, so there is nothing to score. A native speaker's check of the invented names: Not run. The team had no participants and recruits none before submission. So nobody has confirmed that the name list is typical or that no pair matches a known person.
