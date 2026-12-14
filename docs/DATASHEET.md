# Datasheet: Plain Sight multilingual observer report test set

Organisers' template (`docs/05_templates/DATASHEET.md`, CC BY 4.0, Rise Networks), copied at commit `47ea94a`. Owner: Bunmi. Final by Fri 11 Dec 2026. Status: template with notes. The rules ask for one datasheet per dataset the team creates or uses. Copy this file for each further dataset (the organisers' starter pack, each public speech corpus).

1. **Motivation:** why created, by whom, funded by.
2. **Composition:** what each record is, counts, fields (attach data dictionary), label definitions, class balance, missing data. Is it synthetic, public, or authorised? Any personal or sensitive data? (Answer must be no or explain lawful basis and safeguards.)
3. **Collection process:** sources, sampling, tools, time frame, consent, permissions and licences.
4. **Preprocessing:** cleaning, anonymisation, aggregation, suppression thresholds, tools used.
5. **Uses:** intended tasks; tasks it must not be used for.
6. **Distribution:** licence, access, hosting, versioning, checksums.
7. **Maintenance:** owner, update schedule, how to report errors, retention/deletion.
8. **Known limitations and biases:** coverage by language, region, gender, disability; synthetic-data artefacts.

## Notes so far (28 Nov 2026)

- **Our test set:** 25 reports per language (Hausa, Yorùbá, Igbo, Pidgin, English), paraphrased and code-switched, with labels for category and severity. Volunteer recordings plus public clips for Hausa.
- **Consent:** each volunteer agrees in writing before recording. `data/testset/README.md` lists the fields to capture. A voice recording is personal data under the NDPA 2023.
- **Content rules:** fictional parties, fictional polling units (`SIM-#####`), no real person's name.
- **Held out:** the test set trains nothing. The harness checks for leakage.
- **Publication:** audio stays out of the public repo unless the speaker agreed to publication. Transcripts and labels can ship without audio.
- **Starter pack:** the organisers' dictionary sits at `data/starter/DATA_DICTIONARY.md`. All of it is fictional.

## Public speech corpora used by the bake-off (1 Dec 2026)

Each needs its own datasheet by Fri 11 Dec. Facts so far, from `eval/bakeoff/CANDIDATES.md`:

| Corpus | Licence | What we used | How |
| --- | --- | --- | --- |
| FLEURS (`google/fleurs`, revision `70bb2e84b976`) | CC-BY-4.0 | Test split: 100 clips each of Hausa (`ha_ng`), Yorùbá (`yo_ng`), Igbo (`ig_ng`) and American English (`en_us`) | Seeded sample (seed 20261130), scoring only |
| Nigerian Pidgin ASR corpus 1.0 (`asr-nigerian-pidgin/nigerian-pidgin-1.0`, revision `87c615091844`) | CC-BY-4.0 | Test split: 100 clips | Seeded sample, scoring only |

- **Nothing trained or tuned on them.** They score models that others trained.
- **Nothing copied into the repo.** No audio and no sentence. `eval/bakeoff/manifests/*.jsonl` names each clip by its place in the corpus and a SHA-256 of its audio. The clips and sentences sit in a cache folder on the laptop.
- **Personal data:** the clips are voices of the corpora's volunteer speakers, published by the corpus owners under the licences above. We hold them for scoring and share them with no one.
- **Content warning for the Pidgin corpus:** read news sentences. They name real politicians and parties and repeat allegations about named people. That is why no sentence enters the repo.
- **Rejected:** AfriSpeech-200 and NaijaVoices (non-commercial, gated); `benjaminogbonna/nigerian_accented_english_dataset` (source not stated); Common Voice (needs an account and accepted terms).
- **Gap:** no Nigerian-accented English and no spontaneous speech. The team's own clips close it (`data/testset/README.md`).

## Synthetic sets of the evaluation harness (2 Dec 2026)

Three small sets that the prompt 07 suites run on while the team's test set is being built. All in `eval/data/`, written by Claude Code for this project, licensed with the repo.

- **`neutrality_reports.csv`:** 24 reports (14 English, 10 Pidgin) with a slot for a fictional party (Party A to Party E). For the party-swap test only.
- **`masking_cases.csv`:** 56 sentences with fictional personal names marked `[[like this]]`, ten with no name. Names are common Nigerian given names and surnames in invented pairs; well-known public figures were avoided on purpose. For the name-masking test only.
- **`robustness_paraphrases.csv`:** one paraphrase for each of the 56 labelled reports of `eval/triage/devset.csv`.
- **Leakage:** the harness checks each set against the training data before it runs (`eval/harness/leakage.py`).
- **Limits:** one author for all three; no native speaker has reviewed the Pidgin lines; the code-switched variants in the robustness suite are made by rule, not by a speaker. They measure the rules and the model, not real observer speech.

## Draft answers to the eight questions, per dataset

**DRAFT FOR BUNMI, 2 Dec 2026.** Claude Code prepared this section from facts already in the repo, so that the document's sections have material to start from. Nothing above it was changed. It needs Bunmi's judgement, wording and sign-off before any of it counts as the team's statement. Delete this note, and the words "draft", once she has made the text her own.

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
- **Uses.** Scoring only. Nothing was trained or tuned on them. They also supplied the clips for the audio robustness and latency runs of prompt 07.
- **Distribution.** We distribute nothing from them: the repo holds clip ids and audio hashes.
- **Maintenance.** Their owners'. Our manifests pin a revision of each.

### C. Synthetic sets written for this project

The section above ("Synthetic sets of the evaluation harness") covers the three harness sets. Two more exist:

- **`services/ai/plainsight_ai/triage/data/paraphrases.csv`:** 140 synthetic paraphrases in English and Pidgin, written by Claude Code, used to train the triage classifier beside the organisers' reports.
- **`eval/triage/devset.csv`:** 68 synthetic reports (56 labelled, plus injected and off-topic ones), written by Claude Code, used to choose the triage model and its starting threshold. It counts as tuning data, so the harness keeps the test set apart from it.

For all five: no personal data, fictional parties and names only, one author, no native-speaker review of the Pidgin lines, licensed with the repo.

### D. The team's multilingual test set (`data/testset`)

Bunmi's to write once the set exists. On 2 Dec 2026 the folder holds a README and templates and no rows. Facts the answers can start from: the planned size and content rules in the notes at the top of this file; consent fields in `data/testset/README.md`; audio stays out of git unless a speaker agreed in writing to publication; the harness checks it for leakage against training and tuning data before each run. The licence is the team's to decide.
