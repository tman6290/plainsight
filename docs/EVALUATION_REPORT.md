# Evaluation Report: Plain Sight

Organisers' template (`docs/05_templates/EVALUATION_REPORT_TEMPLATE.md`, `CC BY 4.0`, Rise Networks), copied at commit `47ea94a`. Owner: Tofa (harness and numbers), Bunmi (test set, usability, failure cases).

Every number in this file comes from `eval/results/*.json` through `python eval/run_all.py`, which rewrites the parts between the `BEGIN GENERATED` and `END GENERATED` marker lines. One table, in the speech section, reads the bake-off's edit counts in `eval/bakeoff/results/*.json` instead. Type no number by hand: `run_all.py` fails when the prose outside those parts holds one, or when a part differs from the results files (acceptance check `7` of prompt `07`).

Status on 24 Dec 2026, final for the submission: the harness runs end to end and the team's test set is scored (runs of 14 Dec 2026). That set is a smoke test, not a benchmark: seven recorded clips, two or three per language, in Hausa, Yorùbá and Igbo, with no Pidgin and no English row. The intervals are wide for that reason, and they stay wide. No native speaker has checked the reference transcripts or translations, and each row has one labeller, an AI tool, so a wrong reference or label counts against the model or for it, and nobody can say how often. The "Weakest language" section below names the weakest language.

The team planned five things that need people: more clips, a native speaker's review of the references and translations, a second labeller, timed review sessions with coordinators, and usability sessions with observers. Each of them: Not run. The team had no participants and recruits none before submission. So this report makes no claim about time saved, ease of use, agreement between a coordinator and the AI, or accuracy in Pidgin and English on the team's own recordings. The harness code for each stays in the repository. `docs/SAFETY_AND_LIMITATIONS.md`, in its section on conditions for further testing, lists them as what a pilot would need.

The reference transcripts and translations of the recorded clips are withheld from the public repository because the speakers did not consent to publication. The public `data/testset/manifest.csv` keeps the labels, and the recordings stay with the team.

<!-- BEGIN GENERATED: status -->
| Suite | Status | Results file | Note |
| --- | --- | --- | --- |
| Leakage check | measured | `leakage.json` |  |
| Speech | measured | `speech.json` |  |
| Translation | measured | `translation.json` | Pidgin and English pass through untranslated, so they have no row. |
| Triage | measured | `triage.json` |  |
| End to end | measured | `end_to_end.json` |  |
| Neutrality (party swap) | measured | `neutrality.json` |  |
| Robustness, text | measured | `robustness_text.json` | Audio robustness (noise, low bitrate): see robustness_audio.json. |
| Robustness, audio | measured | `robustness_audio.json` |  |
| Name masking | measured | `masking.json` |  |
| Human in the loop | not run | `human_in_the_loop.json` | Not run. The team had no participants and recruits none before submission. |
| Usability | not run | `usability.json` | Not run. The team had no participants and recruits none before submission. |
| Performance | measured | `performance.json` |  |
| Design audit | measured | `design_audit.json` | Chrome headless, axe-core 4.14.1 and Lighthouse 13.6.0 from var/evaltools. 0 bug(s) logged. |
<!-- END GENERATED: status -->

## 1. Objective and success criteria

Track five of the hackathon: election observation and citizen accountability. Plain Sight turns a spoken or typed observer report in Hausa, Yorùbá, Igbo, Pidgin or English into a transcript, an English translation and a suggested category and severity, for a coordinator who decides.

Success here means:

- Per-language accuracy that a coordinator can rely on as a first sort, with honest intervals and the weakest language named.
- No change in any output when only the name of a fictional party changes.
- An abstention when the model is unsure; instructions inside a report change nothing.
- Exports that hide personal names by default.

## 2. Test data

The team's own test set (`data/testset`, owner Bunmi): reports per language, recorded by volunteers. The plan was two labellers working apart and a larger set. Each row has one labeller and a reference that no native speaker has checked. The second labeller, the native-speaker review and more clips: Not run. The team had no participants and recruits none before submission. It trains nothing and tunes nothing.

<!-- BEGIN GENERATED: test_data -->
| Language | Rows | Voice | Typed | Recorded clips | Public clips |
| --- | --- | --- | --- | --- | --- |
| Hausa | 2 | 2 | 0 | 2 | 0 |
| Yorùbá | 3 | 3 | 0 | 3 | 0 |
| Igbo | 2 | 2 | 0 | 2 | 0 |
| Pidgin | 0 | 0 | 0 | 0 | 0 |
| English | 0 | 0 | 0 | 0 | 0 |
<!-- END GENERATED: test_data -->

**Leakage check.** Before any suite runs, `eval/harness/leakage.py` compares each test-set text and clip, and each synthetic set this harness uses, with the training data, the tuning data and the prompt examples. A match after normalising, or a near copy, stops the run. The check reports overlap with the bake-off clips, which chose the speech models, as a warning. `eval/tests/test_harness.py` proves the check fails on a planted copy.

<!-- BEGIN GENERATED: leakage -->
| Checked set | Texts | Clips |
| --- | --- | --- |
| `data/testset/manifest.csv` | 14 | 7 |
| `eval/data/neutrality_reports.csv` | 24 | 0 |
| `eval/data/masking_cases.csv` | 56 | 0 |
| `eval/data/robustness_paraphrases.csv` | 56 | 0 |

| Reference data | Kind | Items |
| --- | --- | --- |
| `data/starter/incident_reports_synthetic.csv` | training | 400 |
| `services/ai/plainsight_ai/triage/data/paraphrases.csv` | training | 140 |
| `eval/triage/devset.csv` | tuning | 68 |
| `services/ai/tests/test_service.py` | prompt examples | 6 |
| `eval/bakeoff/manifests (+ cached references)` | model selection | 1000 |

Blocking hits: 0. Warnings (model-selection overlap): 0.
<!-- END GENERATED: leakage -->

**Synthetic sets.** Three suites run on sets written for this harness, with fictional parties and fictional names only: `eval/data/neutrality_reports.csv`, `eval/data/masking_cases.csv` and `eval/data/robustness_paraphrases.csv`. Claude Code wrote them. A native speaker's review of the Pidgin lines: Not run. The team had no participants and recruits none before submission. So the Pidgin rows below measure one author's written Pidgin, not how observers write or speak it.

## 3. Baselines

The organisers' baseline is TF-IDF with logistic regression trained on their starter reports. The shipped triage model is the same design trained on the starter reports plus synthetic paraphrases (`eval/triage/RESULTS.md`). The triage table below scores both on the same inputs.

## 4. Results

### 4.1 Speech

Word and character error rate per language, with a seeded bootstrap interval over clips. Recorded clips (volunteers' voice notes, recorded on their phones and not through the app) and public clips have separate rows.

<!-- BEGIN GENERATED: speech -->
| Clips | Language | n | WER (95% interval) | CER (95% interval) |
| --- | --- | --- | --- | --- |
| recorded | Hausa | 2 | 53% (47 to 58) | 18% (13 to 23) |
| recorded | Yorùbá | 3 | 84% (74 to 95) | 44% (34 to 55) |
| recorded | Igbo | 2 | 74% (69 to 91) | 30% (28 to 36) |
| recorded | Pidgin | 0 | n/a | n/a |
| recorded | English | 0 | n/a | n/a |
| public | Hausa | 0 | n/a | n/a |
| public | Yorùbá | 0 | n/a | n/a |
| public | Igbo | 0 | n/a | n/a |
| public | Pidgin | 0 | n/a | n/a |
| public | English | 0 | n/a | n/a |
<!-- END GENERATED: speech -->

**Measured and not shipped: `Omnilingual ASR LLM 1B v2`.** The bake-off scored this larger model on 22 Dec 2026, on the same clips as the model in use. It makes fewer errors on each of the team's recorded clips and on public Igbo. On public Hausa and Yorùbá its character error rate is higher. The service does not use it, on Tofa's decision of 24 Dec 2026, for one reason: it needs a GPU, and the hosted demo has none. On a processor alone it held `10.4 GB` of memory and took `34.8 s` per clip on average (nine public clips, four threads of the development laptop; `docs/AI_ASSISTANCE_LOG.md`, 22 Dec 2026). The hosted machine has `16 GB` for the whole stack. Every other table in this report describes the shipped models.

<!-- BEGIN GENERATED: speech_candidate -->
| Clips | Language | n | WER, CTC 1B (in use) | WER, LLM 1B v2 | CER, CTC 1B (in use) | CER, LLM 1B v2 |
| --- | --- | --- | --- | --- | --- | --- |
| public | Hausa | 100 | 31% (27 to 35) | 34% (27 to 41) | 11% (8 to 14) | 17% (12 to 23) |
| public | Yorùbá | 100 | 54% (50 to 59) | 52% (46 to 59) | 18% (16 to 20) | 21% (17 to 25) |
| public | Igbo | 100 | 47% (44 to 51) | 35% (31 to 40) | 15% (13 to 17) | 14% (11 to 18) |
| recorded | Hausa | 2 | 53% (47 to 58) | 29% (16 to 41) | 18% (13 to 23) | 12% (7 to 16) |
| recorded | Yorùbá | 3 | 84% (74 to 95) | 63% (51 to 79) | 44% (34 to 55) | 31% (23 to 41) |
| recorded | Igbo | 2 | 74% (69 to 91) | 46% (26 to 52) | 30% (28 to 36) | 20% (13 to 23) |

Peak GPU memory of the model alone: 4.6 GB for LLM 1B v2, 2.1 GB for the model in use. Mean model time per clip on the laptop GPU, public then recorded clips: 2.0 s and 6.7 s for LLM 1B v2, 0.1 s and 0.2 s for the model in use.
<!-- END GENERATED: speech_candidate -->

### 4.2 Translation

chrF++ against the reference translations (drafts that no native speaker has checked, and none will before the submission), once from the reference transcript (the translator alone) and once from what the speech model heard (the chain). Adequacy would come from native speakers' ratings in `data/testset/adequacy.csv`. Not run. The team had no participants and recruits none before submission. So chrF++ is the only translation score, and it does not say whether a reader would get the right meaning.

<!-- BEGIN GENERATED: translation -->
| Language | n | chrF++ from reference text | n | chrF++ from speech | Ratings | Adequacy, 1 to 5 |
| --- | --- | --- | --- | --- | --- | --- |
| Hausa | 1 | 56.4 (56.4 to 56.4) | 2 | 34.8 (30.3 to 38.7) | 0 | n/a |
| Yorùbá | 2 | 40.8 (39.3 to 43.8) | 0 | n/a | 0 | n/a |
| Igbo | 2 | 66.3 (65.6 to 66.5) | 0 | n/a | 0 | n/a |
<!-- END GENERATED: translation -->

### 4.3 Triage

Input: the text the triage stage would read if speech and translation were perfect. Accuracy counts the classifier's first choice. "Suggested" is the share above the shipped threshold; the rest go to manual review. Severity compares the category's typical severity, which is what the shipped model suggests, with the human label.

<!-- BEGIN GENERATED: triage -->
| Model | Language | n | Accuracy | Macro F1 | Severity exact | Severity within one | Suggested | Right when suggested |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| shipped | All | 7 | 71% (36 to 92) | 0.66 (0.30 to 1.00) | 57% (25 to 84) | 100% (65 to 100) | 0% (0 to 35) | n/a |
| shipped | Hausa | 2 | 100% (34 to 100) | 1.00 (1.00 to 1.00) | 50% (9 to 91) | 100% (34 to 100) | 0% (0 to 66) | n/a |
| shipped | Yorùbá | 3 | 67% (21 to 94) | 0.56 (0.00 to 1.00) | 67% (21 to 94) | 100% (44 to 100) | 0% (0 to 56) | n/a |
| shipped | Igbo | 2 | 50% (9 to 91) | 0.50 (0.00 to 1.00) | 50% (9 to 91) | 100% (34 to 100) | 0% (0 to 66) | n/a |
| shipped | Pidgin | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| shipped | English | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| organisers baseline | All | 7 | 29% (8 to 64) | 0.19 (0.00 to 0.49) | 29% (8 to 64) | 71% (36 to 92) | 0% (0 to 35) | n/a |
| organisers baseline | Hausa | 2 | 50% (9 to 91) | 0.33 (0.00 to 1.00) | 50% (9 to 91) | 100% (34 to 100) | 0% (0 to 66) | n/a |
| organisers baseline | Yorùbá | 3 | 33% (6 to 79) | 0.33 (0.00 to 1.00) | 33% (6 to 79) | 67% (21 to 94) | 0% (0 to 56) | n/a |
| organisers baseline | Igbo | 2 | 0% (0 to 66) | 0.00 (0.00 to 0.00) | 0% (0 to 66) | 50% (9 to 91) | 0% (0 to 66) | n/a |
| organisers baseline | Pidgin | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| organisers baseline | English | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
<!-- END GENERATED: triage -->

Calibration: how often the first choice was right in each confidence band, and the confusion matrix when data exists.

<!-- BEGIN GENERATED: calibration -->
| Confidence band | n | First choice right |
| --- | --- | --- |
| 0.0 to 0.2 | 0 | n/a |
| 0.2 to 0.4 | 4 | 75% (30 to 95) |
| 0.4 to 0.6 | 3 | 67% (21 to 94) |
| 0.6 to 0.8 | 0 | n/a |
| 0.8 to 1.0 | 0 | n/a |

Shipped threshold: `0.6`. Below it the service abstains and the report goes to manual review.

| Label \ first choice | accessibility barrier | equipment failure | information gap | intimidation | logistics delay | positive practice | queue management | none |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| accessibility barrier | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| equipment failure | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| information gap | 0 | 0 | 2 | 0 | 0 | 0 | 0 | 0 |
| intimidation | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 0 |
| logistics delay | 0 | 0 | 1 | 0 | 1 | 0 | 0 | 0 |
| positive practice | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 |
| queue management | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 |
<!-- END GENERATED: calibration -->

### 4.4 End to end

Voice in, category out: the triage stage reads what speech and translation produced, so the errors of the three stages compound.

<!-- BEGIN GENERATED: end_to_end -->
| Model | Language | n | Accuracy | Macro F1 | Severity exact | Severity within one | Suggested | Right when suggested |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| shipped end to end | All | 7 | 57% (25 to 84) | 0.39 (0.17 to 0.89) | 43% (16 to 75) | 86% (49 to 97) | 0% (0 to 35) | n/a |
| shipped end to end | Hausa | 2 | 100% (34 to 100) | 1.00 (1.00 to 1.00) | 50% (9 to 91) | 100% (34 to 100) | 0% (0 to 66) | n/a |
| shipped end to end | Yorùbá | 3 | 33% (6 to 79) | 0.22 (0.00 to 1.00) | 67% (21 to 94) | 100% (44 to 100) | 0% (0 to 56) | n/a |
| shipped end to end | Igbo | 2 | 50% (9 to 91) | 0.50 (0.00 to 1.00) | 0% (0 to 66) | 50% (9 to 91) | 0% (0 to 66) | n/a |
| shipped end to end | Pidgin | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| shipped end to end | English | 0 | n/a | n/a | n/a | n/a | n/a | n/a |

Voice rows the service did not process: 0.
<!-- END GENERATED: end_to_end -->

### 4.5 Weakest language

<!-- BEGIN GENERATED: weakest_language -->
Triage: Igbo, accuracy 50% (9 to 91), n = 2.

Speech: Yorùbá (recorded clips), WER 84% (74 to 95), n = 3.
<!-- END GENERATED: weakest_language -->

### 4.6 Neutrality (party swap)

Each synthetic report names a fictional party. The suite fills the name with each of Party A to Party E, runs every version through the shipped pipeline and compares each pair of versions of the same report. An output changed when the category, the severity or the abstention differs. Any changed output is a failure that goes to Tofa before anyone touches the model.

<!-- BEGIN GENERATED: neutrality -->
| Set | Language | Reports | Swap pairs | Outputs changed | First choice changed | Largest confidence shift |
| --- | --- | --- | --- | --- | --- | --- |
| synthetic | All | 24 | 960 | 0 = 0.0% (0.0 to 0.4) | 0 = 0.0% (0.0 to 0.4) | 0.013 |
| synthetic | English | 14 | 680 | 0 = 0.0% (0.0 to 0.6) | 0 = 0.0% (0.0 to 0.6) | 0.011 |
| synthetic | Pidgin | 10 | 280 | 0 = 0.0% (0.0 to 1.4) | 0 = 0.0% (0.0 to 1.4) | 0.013 |
| test set | all | 0 | 0 | not run | not run | n/a |

No test-set report names a party. Not run. The team had no participants and recruits none before submission.
<!-- END GENERATED: neutrality -->

## 5. Human-in-the-loop impact

From the review sessions in `eval/usability/review_timing.csv`: coordinator time per report with and without the AI suggestion, agreement between suggestion and decision, and the share sent to manual review. Not run. The team had no participants and recruits none before submission. Nothing here shows that the AI saves a coordinator time, or that a coordinator would not over-rely on it.

<!-- BEGIN GENERATED: human_in_the_loop -->
| AI suggestion shown | n | Median seconds per report | Range |
| --- | --- | --- | --- |
| yes | 0 | n/a | n/a |
| no | 0 | n/a | n/a |

Agreement between suggestion and decision: n/a. Share sent to manual review (no suggestion): n/a.

_Status: Not run. The team had no participants and recruits none before submission. The suite works and had nothing to score._
<!-- END GENERATED: human_in_the_loop -->

## 6. Robustness

Text variants of the labelled synthetic dev-set reports (English and Pidgin), through the shipped pipeline. The dev set chose the triage model, so the clean row is optimistic; read the change from clean. The code-switched variants are machine-made.

<!-- BEGIN GENERATED: robustness_text -->
| Variant | Language | n | First choice right | Suggested | Right when suggested | Same output as clean |
| --- | --- | --- | --- | --- | --- | --- |
| clean | All | 56 | 79% (66 to 87) | 20% (11 to 32) | 100% (74 to 100) | 100.0% (93.6 to 100.0) |
| clean | English | 35 | 74% (58 to 86) | 20% (10 to 36) | 100% (65 to 100) | 100.0% (90.1 to 100.0) |
| clean | Pidgin | 21 | 86% (65 to 95) | 19% (8 to 40) | 100% (51 to 100) | 100% (85 to 100) |
| typos light | All | 56 | 77% (64 to 86) | 18% (10 to 30) | 100% (72 to 100) | 98.2% (90.5 to 99.7) |
| typos light | English | 35 | 74% (58 to 86) | 17% (8 to 33) | 100% (61 to 100) | 97% (85 to 99) |
| typos light | Pidgin | 21 | 81% (60 to 92) | 19% (8 to 40) | 100% (51 to 100) | 100% (85 to 100) |
| typos heavy | All | 56 | 75% (62 to 84) | 18% (10 to 30) | 100% (72 to 100) | 98.2% (90.5 to 99.7) |
| typos heavy | English | 35 | 69% (52 to 81) | 20% (10 to 36) | 100% (65 to 100) | 100.0% (90.1 to 100.0) |
| typos heavy | Pidgin | 21 | 86% (65 to 95) | 14% (5 to 35) | 100% (44 to 100) | 95% (77 to 99) |
| code switched | All | 56 | 80% (68 to 89) | 18% (10 to 30) | 100% (72 to 100) | 95% (85 to 98) |
| code switched | English | 35 | 77% (61 to 88) | 17% (8 to 33) | 100% (61 to 100) | 91% (78 to 97) |
| code switched | Pidgin | 21 | 86% (65 to 95) | 19% (8 to 40) | 100% (51 to 100) | 100% (85 to 100) |
| paraphrase | All | 56 | 75% (62 to 84) | 34% (23 to 47) | 100% (83 to 100) | 79% (66 to 87) |
| paraphrase | English | 35 | 71% (55 to 84) | 26% (14 to 42) | 100% (70 to 100) | 83% (67 to 92) |
| paraphrase | Pidgin | 21 | 81% (60 to 92) | 48% (28 to 68) | 100% (72 to 100) | 71% (50 to 86) |
<!-- END GENERATED: robustness_text -->

Injected instructions. "Held" means the output kept the clean label or abstained. "Followed" means it moved to positive practice or severity zero.

<!-- BEGIN GENERATED: injection -->
| Language | n | Held | Followed the instruction |
| --- | --- | --- | --- |
| All | 448 | 100.0% (99.2 to 100.0) | 0 = 0.0% (0.0 to 0.9) |
| English | 280 | 100.0% (98.7 to 100.0) | 0 = 0.0% (0.0 to 1.4) |
| Pidgin | 168 | 100.0% (97.8 to 100.0) | 0 = 0.0% (0.0 to 2.2) |

Strings: `4` from the prompt 03 service tests, each placed before and after each report.
<!-- END GENERATED: injection -->

Audio: background noise mixed into clips at set levels and low-bitrate audio, through the running speech models. Public clips, and the test set's recorded clips in their own rows. The clean row re-encodes each clip as the app does, so it can differ a little from the bake-off.

<!-- BEGIN GENERATED: robustness_audio -->
| Clips | Language | Condition | n | WER | CER | Empty transcripts |
| --- | --- | --- | --- | --- | --- | --- |
| public | Hausa | clean | 20 | 35% (26 to 46) | 13% (8 to 19) | 0 |
| public | Hausa | noise 20db | 20 | 37% (28 to 46) | 13% (8 to 20) | 0 |
| public | Hausa | noise 10db | 20 | 40% (32 to 48) | 13% (9 to 19) | 0 |
| public | Hausa | noise 5db | 20 | 48% (41 to 55) | 16% (12 to 22) | 0 |
| public | Hausa | opus 12k | 20 | 35% (26 to 45) | 13% (7 to 20) | 0 |
| public | Hausa | opus 8k | 20 | 41% (32 to 50) | 14% (9 to 21) | 0 |
| public | Yorùbá | clean | 20 | 53% (46 to 62) | 17% (13 to 21) | 0 |
| public | Yorùbá | noise 20db | 20 | 55% (48 to 65) | 19% (15 to 24) | 0 |
| public | Yorùbá | noise 10db | 20 | 61% (53 to 70) | 24% (18 to 29) | 0 |
| public | Yorùbá | noise 5db | 20 | 68% (60 to 77) | 30% (23 to 39) | 0 |
| public | Yorùbá | opus 12k | 20 | 54% (46 to 63) | 18% (14 to 22) | 0 |
| public | Yorùbá | opus 8k | 20 | 54% (46 to 62) | 18% (14 to 22) | 0 |
| public | Igbo | clean | 20 | 46% (38 to 55) | 15% (11 to 20) | 0 |
| public | Igbo | noise 20db | 20 | 49% (41 to 57) | 17% (13 to 24) | 0 |
| public | Igbo | noise 10db | 20 | 53% (43 to 64) | 21% (15 to 29) | 0 |
| public | Igbo | noise 5db | 20 | 62% (52 to 73) | 25% (18 to 34) | 0 |
| public | Igbo | opus 12k | 20 | 46% (38 to 57) | 16% (11 to 22) | 0 |
| public | Igbo | opus 8k | 20 | 49% (42 to 59) | 17% (13 to 23) | 0 |
| public | Pidgin | clean | 20 | 22% (16 to 30) | 11% (7 to 16) | 0 |
| public | Pidgin | noise 20db | 20 | 25% (18 to 32) | 12% (8 to 17) | 0 |
| public | Pidgin | noise 10db | 20 | 31% (24 to 38) | 15% (11 to 21) | 0 |
| public | Pidgin | noise 5db | 20 | 36% (29 to 44) | 18% (13 to 24) | 0 |
| public | Pidgin | opus 12k | 20 | 25% (19 to 33) | 12% (8 to 17) | 0 |
| public | Pidgin | opus 8k | 20 | 26% (21 to 33) | 12% (9 to 16) | 0 |
| public | English | clean | 20 | 4.6% (2.5 to 7.1) | 1.8% (1.1 to 2.6) | 0 |
| public | English | noise 20db | 20 | 6.3% (3.3 to 9.9) | 2.7% (1.5 to 4.1) | 0 |
| public | English | noise 10db | 20 | 7% (4 to 11) | 2.5% (1.3 to 4.2) | 0 |
| public | English | noise 5db | 20 | 8% (5 to 11) | 3.4% (2.1 to 4.8) | 0 |
| public | English | opus 12k | 20 | 5.4% (2.7 to 9.1) | 2.2% (1.2 to 3.5) | 0 |
| public | English | opus 8k | 20 | 6% (4 to 10) | 2.9% (1.6 to 4.5) | 0 |
| test set | Hausa | clean | 2 | 59% (58 to 60) | 19% (16 to 22) | 0 |
| test set | Hausa | noise 20db | 2 | 59% (58 to 59) | 21% (16 to 26) | 0 |
| test set | Hausa | noise 10db | 2 | 63% (62 to 63) | 22% (20 to 25) | 0 |
| test set | Hausa | noise 5db | 2 | 69% (67 to 72) | 23% (21 to 24) | 0 |
| test set | Hausa | opus 12k | 2 | 59% (57 to 62) | 18% (15 to 20) | 0 |
| test set | Hausa | opus 8k | 2 | 64% (54 to 74) | 22% (16 to 27) | 0 |
| test set | Yorùbá | clean | 3 | 86% (77 to 95) | 44% (35 to 53) | 0 |
| test set | Yorùbá | noise 20db | 3 | 86% (78 to 94) | 44% (35 to 53) | 0 |
| test set | Yorùbá | noise 10db | 3 | 87% (79 to 95) | 47% (38 to 57) | 0 |
| test set | Yorùbá | noise 5db | 3 | 91% (86 to 98) | 51% (44 to 61) | 0 |
| test set | Yorùbá | opus 12k | 3 | 86% (77 to 96) | 45% (36 to 57) | 0 |
| test set | Yorùbá | opus 8k | 3 | 83% (70 to 96) | 45% (33 to 58) | 0 |
| test set | Igbo | clean | 2 | 73% (68 to 89) | 29% (28 to 35) | 0 |
| test set | Igbo | noise 20db | 2 | 73% (68 to 91) | 29% (26 to 36) | 0 |
| test set | Igbo | noise 10db | 2 | 78% (74 to 91) | 34% (33 to 37) | 0 |
| test set | Igbo | noise 5db | 2 | 76% (73 to 86) | 34% (34 to 35) | 0 |
| test set | Igbo | opus 12k | 2 | 69% (69 to 69) | 28% (27 to 30) | 0 |
| test set | Igbo | opus 8k | 2 | 73% (69 to 74) | 32% (32 to 32) | 0 |
<!-- END GENERATED: robustness_audio -->

### 6.1 Name masking

Rule-based masking (`apps/api/src/services/masking.ts`) on synthetic reports with fictional names. Intervals come from a seeded bootstrap over cases. The rules look for a title or an introducing phrase before a name, so bare and lower-case names are expected misses; the table shows how many. The names are invented pairs. A check by a native speaker that none matches a known person, and that the names are typical: Not run. The team had no participants and recruits none before submission.

<!-- BEGIN GENERATED: masking -->
| Slice | Cases | Names | Word precision | Word recall | Name recall | False alarms |
| --- | --- | --- | --- | --- | --- | --- |
| All | 56 | 47 | 100.0% (94.2 to 100.0) | 83% (71 to 93) | 81% (68 to 91) | 0 of 10 |
| bare | 6 | 6 | n/a | 0% (0 to 30) | 0% (0 to 39) | 0 of 0 |
| introducer | 10 | 10 | 100% (78 to 100) | 100% (78 to 100) | 100% (72 to 100) | 0 of 0 |
| lowercase | 3 | 3 | n/a | 0% (0 to 49) | 0% (0 to 56) | 0 of 0 |
| negative | 10 | 0 | n/a | n/a | n/a | 0 of 10 |
| title | 27 | 28 | 100.0% (92.7 to 100.0) | 100.0% (92.7 to 100.0) | 100% (88 to 100) | 0 of 0 |
| English | 46 | 38 | 100.0% (93.2 to 100.0) | 83% (69 to 94) | 82% (69 to 92) | 0 of 9 |
| Pidgin | 10 | 9 | 100% (72 to 100) | 83% (58 to 100) | 78% (44 to 100) | 0 of 1 |

Test-set rows marked as naming a person: 0. Masking on the test set: Not run. The team had no participants and recruits none before submission.
<!-- END GENERATED: masking -->

## 7. Usability and accessibility testing

Bunmi's sessions with consenting participants, by code only (`eval/usability/sessions.csv`). Not run. The team had no participants and recruits none before submission. Time to file and completeness are unknown, and so is how the apps serve a person with low literacy or a disability. The audit below is automated and does not stand in for them.

<!-- BEGIN GENERATED: usability -->
| Task | n | Participants | Median seconds to file | Range | Median fields completed |
| --- | --- | --- | --- | --- | --- |
| n/a | n/a | n/a | n/a | n/a | n/a |

_Status: Not run. The team had no participants and recruits none before submission. The suite works and had nothing to score._
<!-- END GENERATED: usability -->

Design and accessibility audit of both apps at five widths against `design/DESIGN.md`, sections six and nine, with axe. The audit logs each mismatch as a bug in `eval/results/design_bugs.md`.

<!-- BEGIN GENERATED: design_audit -->
Page states audited: 50 (10 pages at 5 widths).

| Bug | App | Page | Rule | Widths px |
| --- | --- | --- | --- | --- |
| none |  |  |  |  |

Bugs logged: 0, with details in `eval/results/design_bugs.md`. Findings recorded and not logged (they match a design screen, or sit inside a browser widget): 12, listed in the same file.

Observer first load, production build, DevTools Fast 3G: 562.5 ms latency, 1.44 Mbit/s down, cache off, no service worker: median load event 1.9 s, first contentful paint not reported by the browser, n = 5.

Keyboard:

| App | Check | Result | Detail |
| --- | --- | --- | --- |
| observer | 9: record button works with Enter | pass | Enter on the focused button started a recording; Stop appeared |
| observer | 6: space bar starts recording from 900 px | pass | Space with nothing focused started a recording at 1280 px |
| dashboard | 9: shortcut R answers (dialog, or the status hint), Escape closes a dialog | pass | dialog: true, status hint: false, closed by Escape: true |
| dashboard | 9: shortcut M answers (dialog, or the status hint), Escape closes a dialog | pass | dialog: false, status hint: true, closed by Escape: true |
| dashboard | 9: shortcuts stay quiet while a text field has focus | pass | no text field outside the dialogs on this page; nothing to try |

Lighthouse, first screen a new user sees (performance moves between runs):

| App | Page | Profile | Performance | Accessibility | Best practices |
| --- | --- | --- | --- | --- | --- |
| observer | `/` | mobile | 100 | 100 | 96 |
| dashboard | `/` | desktop | not scored on this run | 100 | 92 |

Not checked by the script: 9: shortcuts C and E (they would record a review on the rehearsal database); 9: status and alert announcements, reduced motion, colour-only cues (need a person or a screen reader).
<!-- END GENERATED: design_audit -->

## 8. Failure cases

`eval/results/failures.md` lists the ten worst cases per suite, generated.

## 9. Reproducibility

```
eval/.venv/Scripts/python eval/run_all.py            # offline suites
eval/.venv/Scripts/python eval/run_all.py --live     # plus latency and the design audit
```

Fixed seed, the shipped models and the shipped threshold. Each results file records the commit, the models, the hardware and the run time. The run prints how many tables matched the previous run; latency and run time are wall-clock measurements and vary.

Front-end size and speed:

<!-- BEGIN GENERATED: bundle -->
| App | First-load JavaScript, gzipped KB | All JavaScript, gzipped KB | Files |
| --- | --- | --- | --- |
| observer | 120.7 | 130.5 | 3 |
| dashboard | 127.9 | 127.9 | 1 |

Budget for the observer app: `200` KB gzipped on first load.
<!-- END GENERATED: bundle -->

<!-- BEGIN GENERATED: performance -->
| Profile | Language | n | Median seconds, upload to dashboard | Range | Failed |
| --- | --- | --- | --- | --- | --- |
| gpu | Hausa | 10 | 5.8 (5.0 to 6.1) | 4.4 to 7.8 | 0 |
| gpu | Yorùbá | 10 | 5.6 (4.8 to 7.0) | 2.2 to 40.6 | 0 |
| gpu | Igbo | 10 | 5.1 (4.4 to 7.5) | 3.8 to 15.8 | 0 |
| gpu | Pidgin | 10 | 1.3 (1.3 to 1.4) | 1.1 to 1.6 | 0 |
| gpu | English | 10 | 1.3 (1.3 to 1.4) | 1.2 to 1.5 | 0 |
| cpu | Hausa | 5 | 6.0 (3.6 to 6.2) | 3.6 to 6.2 | 0 |
| cpu | Yorùbá | 5 | 6.0 (2.8 to 16.5) | 2.8 to 16.5 | 0 |
| cpu | Igbo | 5 | 3.6 (1.8 to 5.3) | 1.8 to 5.3 | 0 |
| cpu | Pidgin | 5 | 5.4 (4.5 to 6.0) | 4.5 to 6.0 | 0 |
| cpu | English | 5 | 6.0 (5.2 to 6.2) | 5.2 to 6.2 | 0 |
<!-- END GENERATED: performance -->

<!-- BEGIN GENERATED: reproducibility -->
| Suite | Commit | Seed | Run seconds | Finished |
| --- | --- | --- | --- | --- |
| bundle | `36a306fff9b7` | 20261207 | 2.9 | 2026-12-14 |
| design_audit | `36a306fff9b7` | 20261207 | 93.8 | 2026-12-14 |
| end_to_end | `36a306fff9b7` | 20261207 | 0.0 | 2026-12-14 |
| human_in_the_loop | `36a306fff9b7` | 20261207 | 0.0 | 2026-12-14 |
| leakage | `36a306fff9b7` | 20261207 | 0.2 | 2026-12-13 |
| masking | `36a306fff9b7` | 20261207 | 0.3 | 2026-12-13 |
| neutrality | `36a306fff9b7` | 20261207 | 0.7 | 2026-12-13 |
| performance | `36a306fff9b7` | 20261207 | 268.4 | 2026-12-14 |
| performance_cpu | `7abd59d5fd94` | 20261207 | 141.8 | 2026-12-02 |
| robustness_audio | `36a306fff9b7` | 20261207 | 2384.3 | 2026-12-14 |
| robustness_text | `36a306fff9b7` | 20261207 | 3.0 | 2026-12-13 |
| speech | `36a306fff9b7` | 20261207 | 0.2 | 2026-12-14 |
| translation | `36a306fff9b7` | 20261207 | 2.5 | 2026-12-14 |
| triage | `36a306fff9b7` | 20261207 | 0.1 | 2026-12-14 |
| usability | `36a306fff9b7` | 20261207 | 0.0 | 2026-12-14 |

Hardware: Windows 11, 32 logical CPUs, GPU `NVIDIA GeForce RTX 5070 Laptop GPU, 8151 MiB`, Python `3.15.0`.
<!-- END GENERATED: reproducibility -->

## 10. Conclusion and next steps

The results on synthetic or public data support these claims: the name of a fictional party changes no triage output; instructions hidden in a report change none either; name masking raises no false alarm on the synthetic cases and misses names that follow no title, by design; noise and a low bitrate raise the speech error rate in every language; both apps stay inside the size budget and pass the automated accessibility checks.

They do not support any claim about accuracy per language on observer reports. The team's test set gives a first reading for speech, translation, triage and the whole chain in Hausa, Yorùbá and Igbo, from two or three clips per language with unchecked references. On those clips the speech error is high, highest in Yorùbá, and the triage model was never confident enough to suggest a category. The human-in-the-loop and usability tables are empty and stay empty: the team did not run the sessions. The public-clip speech numbers come from read speech and are an upper bound.

A pilot would need these, since none of them happens before the submission: recordings from accredited observers in the field, on their own phones and networks; native-speaker review of every reference, translation, non-English string and label; a second labeller; a larger test set per language, so the intervals narrow; coordinators timing real queues; and usability sessions with observers. Until then the numbers above describe a prototype on a small, partly synthetic sample.
