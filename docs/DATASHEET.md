# Datasheet: Plain Sight multilingual observer report test set

Organisers' template (`docs/05_templates/DATASHEET.md`, CC BY 4.0, Rise Networks), copied at commit `47ea94a`. Owner: Bunmi. The rules ask for one datasheet per dataset the team creates or uses. This file holds all four, in sections A to D below, each answering the template's eight questions.

1. **Motivation:** why created, by whom, funded by.
2. **Composition:** what each record is, counts, fields (attach data dictionary), label definitions, class balance, missing data. Is it synthetic, public, or authorised? Any personal or sensitive data? (Answer must be no or explain lawful basis and safeguards.)
3. **Collection process:** sources, sampling, tools, time frame, consent, permissions and licences.
4. **Preprocessing:** cleaning, anonymisation, aggregation, suppression thresholds, tools used.
5. **Uses:** intended tasks; tasks it must not be used for.
6. **Distribution:** licence, access, hosting, versioning, checksums.
7. **Maintenance:** owner, update schedule, how to report errors, retention/deletion.
8. **Known limitations and biases:** coverage by language, region, gender, disability; synthetic-data artefacts.

## Planning rules for the test set (28 Nov 2026)

- **Target:** 25 reports per language (Hausa, Yorùbá, Igbo, Pidgin, English), paraphrased and code-switched, with labels for category and severity. The set got to seven clips (section D). The rest: Not run. The team had no participants and recruits none before submission.
- **Consent:** the plan asked each volunteer to agree in writing before recording (`data/testset/README.md`, Consent). That did not happen: each speaker agreed verbally before recording, to evaluation by the team only, and the team holds no written record. A voice recording is personal data under the NDPA 2023.
- **Content rules:** fictional parties, fictional polling units (`SIM-#####`), no real person's name.
- **Held out:** the test set trains nothing. The harness checks for leakage.
- **Publication:** audio stays out of the public repo unless the speaker agreed to publication. Transcripts and labels can ship without audio.
- **Starter pack:** the organisers' dictionary sits at `data/starter/DATA_DICTIONARY.md`. All of it is fictional.

## Public speech corpora used by the bake-off (1 Dec 2026)

From `eval/bakeoff/CANDIDATES.md`. Section B below answers the remaining questions.

| Corpus | Licence | What we used | How |
| --- | --- | --- | --- |
| FLEURS (`google/fleurs`, revision `70bb2e84b976`) | CC-BY-4.0 | Test split: 100 clips each of Hausa (`ha_ng`), Yorùbá (`yo_ng`), Igbo (`ig_ng`) and American English (`en_us`) | Seeded sample (seed 20261130), scoring only |
| Nigerian Pidgin ASR corpus 1.0 (`asr-nigerian-pidgin/nigerian-pidgin-1.0`, revision `87c615091844`) | CC-BY-4.0 | Test split: 100 clips | Seeded sample, scoring only |

- **Nothing trained or tuned on them.** They score models that others trained.
- **Nothing copied into the repo.** No audio and no sentence. `eval/bakeoff/manifests/*.jsonl` names each clip by its place in the corpus and a SHA-256 of its audio. The clips and sentences sit in a cache folder on the laptop.
- **Personal data:** the clips are voices of the corpora's volunteer speakers, published by the corpus owners under the licences above. We hold them for scoring and share them with no one.
- **Content warning for the Pidgin corpus:** read news sentences. They name real politicians and parties and repeat allegations about named people. That is why no sentence enters the repo.
- **Rejected:** AfriSpeech-200 and NaijaVoices (non-commercial, gated); `benjaminogbonna/nigerian_accented_english_dataset` (source not stated); Common Voice (needs an account and accepted terms).
- **Gap:** no Nigerian-accented English and no spontaneous speech. The team's seven clips add a little spontaneous speech in Hausa, Yorùbá and Igbo, and no English. More clips: Not run. The team had no participants and recruits none before submission.

## Synthetic sets of the evaluation harness (2 Dec 2026)

Three small sets that the prompt 07 suites run on. All in `eval/data/`, written by Claude Code for this project, licensed with the repo.

- **`neutrality_reports.csv`:** 24 reports (14 English, 10 Pidgin) with a slot for a fictional party (Party A to Party E). For the party-swap test only.
- **`masking_cases.csv`:** 56 sentences with fictional personal names marked `[[like this]]`, ten with no name. Names are common Nigerian given names and surnames in invented pairs; the set avoids well-known public figures on purpose. For the name-masking test only.
- **`robustness_paraphrases.csv`:** one paraphrase for each of the 56 labelled reports of `eval/triage/devset.csv`.
- **Leakage:** the harness checks each set against the training data before it runs (`eval/harness/leakage.py`).
- **Limits:** one author for all three; the code-switched variants in the robustness suite are made by rule, not by a speaker. A native speaker's review of the Pidgin lines, and a check of the invented names: Not run. The team had no participants and recruits none before submission. The sets measure the rules and the model, not real observer speech.

## The eight questions, per dataset

### A. The organisers' synthetic starter pack (`data/starter`)

1. **Motivation.** Created by Rise Networks for the #AI4Elections Hackathon 2026, so teams can build without real electoral data.
2. **Composition.** Three CSV files and a dictionary (`data/starter/DATA_DICTIONARY.md`): 900 fictional polling units (`SIM-#####`), 400 fictional incident reports in English across seven categories with a severity from 0 to 4, and fictional logistics deliveries. Synthetic. No personal data.
3. **Collection.** Copied unchanged from the organisers' repository at commit `47ea94a`; the SHA-256 of each file matched their copy (`docs/AI_ASSISTANCE_LOG.md`, 28 Nov).
4. **Preprocessing.** None. The app loads seven of the polling-unit columns.
5. **Uses.** The polling-unit list, training text for the triage classifier, and demo reports. Not a description of any real place or event.
6. **Distribution.** CC BY 4.0, Rise Networks. In this repo, read-only.
7. **Maintenance.** The organisers'. We do not edit it.
8. **Limits.** English only. Template-like sentences. A model trained on it has seen no real report.

### B. Public speech corpora (scoring only)

The table and notes above ("Public speech corpora used by the bake-off") already answer composition, collection, licence and limits. To add:

- **Motivation.** Others built them for speech research; we used their test splits to compare speech models.
- **Uses.** Scoring only. The team trained and tuned nothing on them. They also supplied the clips for the audio robustness and latency runs of prompt 07.
- **Distribution.** We distribute nothing from them: the repo holds clip ids and audio hashes.
- **Maintenance.** Their owners'. Our manifests pin a revision of each.

### C. Synthetic sets written for this project

The section above ("Synthetic sets of the evaluation harness") covers the three harness sets. Two more exist:

- **`services/ai/plainsight_ai/triage/data/paraphrases.csv`:** 140 synthetic paraphrases in English and Pidgin, written by Claude Code, used to train the triage classifier beside the organisers' reports.
- **`eval/triage/devset.csv`:** 68 synthetic reports (56 labelled, plus injected and off-topic ones), written by Claude Code, used to choose the triage model and its starting threshold. It counts as tuning data, so the harness keeps the test set apart from it.

For all five: no personal data, fictional parties and names only, one author, no native-speaker review of the Pidgin lines or of the invented names (final: see above), licensed with the repo.

### D. The team's multilingual test set (`data/testset`)

1. **Motivation.** Built by Team Farinu to measure the prototype on real voices in Nigerian languages, which the organisers' English starter reports cannot do.
2. **Composition.** Seven voice recordings, final for the submission: two Hausa, three Yorùbá, two Igbo; none in Pidgin or English. One row per clip in `data/testset/manifest.csv` (columns in `data/testset/README.md`): clip id, language, speaker code, consent flag, variation (plain, noisy or code-switched), a category and a severity from 0 to 4, a fictional polling unit, and flags for any party or person named. Each speaker's verbal agreement covers evaluation of their row by the team, and nothing else. A voice is personal data under the NDPA 2023, so the speakers appear only as codes (S01 to S07).
3. **Collection.** Volunteers aged 18 or over recorded voice notes on their own phones, not through the app, in early December 2026, and sent them over WhatsApp. Each speaker agreed verbally before recording, to evaluation by the team only. The team holds no written record (`data/testset/README.md`, Consent). Each report uses a fictional `SIM-#####` unit and names no real person. One recording (`ig-002`) was withdrawn because its speaker referred to a real official.
4. **Preprocessing.** One clip trimmed (`yo-002.trim.mp4`). For five clips the team supplied a reference transcript; for two (`yo-001`, `yo-002`) an AI tool drafted it. No native speaker has checked any reference or translation. Category and severity labels are provisional, with one labeller, an AI tool. The native-speaker check and the second labeller: Not run. The team had no participants and recruits none before submission.
5. **Uses.** Held-out evaluation only: speech, translation, triage and end-to-end accuracy in `EVALUATION_REPORT.md`. It trains and tunes nothing, and the harness checks it for leakage before each run. Do not use it to train a model or to identify a speaker.
6. **Distribution.** The manifest ships with the repo with the reference transcript and translation left empty. The recordings and reference text stay out of the repository, on the team's laptop: every row has `consent_public = no`. WhatsApp carried the recordings to the team, so copies may remain in those chats. The team sent no recording to a speech or AI service. The AI tool that set the labels, Claude Code, runs as a cloud service, and it read the reference text of the clips.
7. **Maintenance.** Owner: Bunmi. A speaker withdraws with a message to the team, and the team deletes that speaker's clips. No written consent record exists, in the repository or outside it.
8. **Limits.** A smoke test, not a benchmark: seven clips, two or three per language, no Pidgin or English, few speakers, voice notes rather than recordings made in the app, and unchecked references and labels, so a wrong one moves a score either way. Section 5 of `SAFETY_AND_LIMITATIONS.md` lists what a pilot would need.
