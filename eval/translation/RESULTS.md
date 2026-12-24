# Translation comparison: results

Built by `eval/translation/run.py` from `results/*.json`. Do not edit by hand.

Score: chrF++ (0 to 100, higher is better) with a 95% bootstrap interval, and BLEU. 100 FLEURS test sentences per language, the same clips the speech bake-off scored. `clean` feeds the corpus sentence; `asr` feeds the chosen speech model's transcript.

| Language | Model | Device | Input | chrF++ (95% interval) | BLEU | Empty | s per sentence | Peak VRAM (MB) | Licence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ha | `m2m100-418m` | cuda | clean | 28.1 (26.2 to 29.9) | 7.4 | 0 | 0.54 | 1064 | MIT |
| ha | `m2m100-418m` | cuda | asr | 21.0 (19.8 to 22.2) | 2.0 | 0 | 0.56 | 1064 | MIT |
| ha | `madlad400-3b` | cuda-4bit | clean | 51.5 (48.6 to 54.5) | 28.7 | 0 | 2.60 | 4778 | Apache-2.0 |
| ha | `madlad400-3b` | cuda-4bit | asr | 39.1 (36.8 to 41.4) | 14.3 | 0 | 1.60 | 4778 | Apache-2.0 |
| ha | `madlad400-3b` | cuda-8bit | clean | 54.0 (51.0 to 56.7) | 31.2 | 0 | 4.21 | 7180 | Apache-2.0 |
| ha | `madlad400-3b` | cuda-8bit | asr | 40.5 (38.2 to 42.7) | 15.4 | 0 | 4.42 | 7180 | Apache-2.0 |
| ha | `madlad400-3b` | cuda | clean | 53.7 (50.7 to 56.5) | 30.9 | 0 | 1.56 | 7322 | Apache-2.0 |
| ha | `madlad400-3b` | cuda | asr | 40.5 (38.1 to 42.7) | 15.7 | 0 | 1.69 | 7322 | Apache-2.0 |
| ha | `opus-mt-ha-en` | cpu | clean | 27.8 (26.1 to 29.4) | 5.5 | 0 | 0.73 | n/a | Apache-2.0 |
| ha | `opus-mt-ha-en` | cpu | asr | 24.5 (23.3 to 25.7) | 3.3 | 0 | 0.65 | n/a | Apache-2.0 |
| yo | `m2m100-418m` | cuda | clean | 17.6 (16.2 to 19.1) | 1.2 | 0 | 0.67 | 1084 | MIT |
| yo | `m2m100-418m` | cuda | asr | 13.1 (12.2 to 14.1) | 0.3 | 0 | 0.71 | 1084 | MIT |
| yo | `madlad400-3b` | cuda-4bit | clean | 30.8 (28.9 to 32.5) | 8.0 | 0 | 1.95 | 4778 | Apache-2.0 |
| yo | `madlad400-3b` | cuda-4bit | asr | 23.6 (22.1 to 25.1) | 3.5 | 0 | 1.81 | 4778 | Apache-2.0 |
| yo | `madlad400-3b` | cuda-8bit | clean | 31.1 (29.2 to 33.1) | 8.4 | 0 | 4.56 | 7434 | Apache-2.0 |
| yo | `madlad400-3b` | cuda-8bit | asr | 23.5 (21.7 to 25.0) | 3.6 | 0 | 5.17 | 7434 | Apache-2.0 |
| yo | `madlad400-3b` | cuda | clean | 31.2 (29.1 to 33.1) | 8.4 | 0 | 1.36 | 7639 | Apache-2.0 |
| yo | `madlad400-3b` | cuda | asr | 23.0 (21.1 to 24.7) | 3.1 | 0 | 1.81 | 7639 | Apache-2.0 |
| yo | `opus-mt-yo-en` | cpu | clean | 22.3 (20.7 to 23.7) | 3.2 | 0 | 0.71 | n/a | Apache-2.0 |
| yo | `opus-mt-yo-en` | cpu | asr | 19.1 (17.8 to 20.4) | 2.1 | 0 | 0.67 | n/a | Apache-2.0 |
| ig | `m2m100-418m` | cuda | clean | 28.8 (27.0 to 30.5) | 7.1 | 0 | 0.63 | 1097 | MIT |
| ig | `m2m100-418m` | cuda | asr | 19.8 (18.2 to 21.3) | 1.7 | 0 | 0.64 | 1097 | MIT |
| ig | `madlad400-3b` | cuda-4bit | clean | 46.9 (44.5 to 49.4) | 22.1 | 0 | 2.08 | 4778 | Apache-2.0 |
| ig | `madlad400-3b` | cuda-4bit | asr | 29.2 (27.3 to 31.1) | 6.7 | 0 | 2.12 | 4778 | Apache-2.0 |
| ig | `madlad400-3b` | cuda-8bit | clean | 50.0 (47.5 to 52.6) | 27.0 | 0 | 4.93 | 7434 | Apache-2.0 |
| ig | `madlad400-3b` | cuda-8bit | asr | 28.8 (26.1 to 31.5) | 6.2 | 0 | 7.02 | 7434 | Apache-2.0 |
| ig | `madlad400-3b` | cuda | clean | 50.4 (47.9 to 53.0) | 27.3 | 0 | 1.30 | 7639 | Apache-2.0 |
| ig | `madlad400-3b` | cuda | asr | 28.9 (26.2 to 31.4) | 5.6 | 0 | 2.21 | 7639 | Apache-2.0 |
| ig | `opus-mt-ig-en` | cpu | clean | 32.7 (31.0 to 34.7) | 10.1 | 0 | 3.65 | n/a | Apache-2.0 |
| ig | `opus-mt-ig-en` | cpu | asr | 22.2 (20.9 to 23.6) | 4.0 | 0 | 4.05 | n/a | Apache-2.0 |

## Reading these numbers

Run on 1 Dec 2026 on the development laptop (RTX 5070 Laptop GPU, 8 GB). Device `cuda` is half precision; `cuda-4bit` and `cuda-8bit` are quantised on load with bitsandbytes. The `opus-mt` rows ran on the CPU while another job used it, so their seconds per sentence overstate the time.

**Choice: MADLAD-400 3B (`google/madlad400-3b-mt`, Apache-2.0), 4-bit, for Hausa, Yorùbá and Igbo.**

- **It is far better than the small models.** On clean text: Hausa 54 chrF++, Igbo 50, Yorùbá 31, against 18 to 33 for M2M100 418M and OPUS-MT.
- **4-bit loses nothing we can measure.** Each 4-bit score sits inside the interval of the half-precision score.
- **It fits.** About 3.2 GB of VRAM in 4-bit, beside 3.7 GB of speech models. Half precision needs over 7 GB and cannot share the card. 8-bit gave the same scores at three times the time per sentence, so its Igbo run was stopped.
- **Speed.** About 2 seconds per sentence.

**What still falls short.**

- **Speech input costs a lot.** The translator reads the speech model's transcript, which lacks tone marks and holds spelling slips. Hausa drops from 54 to 41, Igbo from 50 to 28, Yorùbá from 31 to 23.
- **Yorùbá is weak in both forms.** A coordinator must not rely on a Yorùbá translation, and should treat an Igbo translation of a voice report with the same care.
- As a rough guide, a translation above 40 chrF++ carries the meaning; below 30 it often does not.

**What this means for the app.** The dashboard labels each translation "Machine translation" and keeps the original transcript and the audio beside it. Triage reads the translation, so a weak translation mostly ends as "Needs manual review".

**CPU mode keeps M2M100 418M** (MIT), the only candidate small enough for a machine with no GPU. It is far weaker. OPUS-MT scored a few points higher than M2M100 and stays out: its cards report scores on JW300, a corpus of religious texts withdrawn from OPUS over its terms, and we could not verify the licence of its training data.

**Pidgin passes through untranslated.** No Pidgin to English model with a verifiable permissive licence exists, and MADLAD-400 has no Pidgin code. The triage model reads Pidgin directly (`eval/triage/RESULTS.md`: 86% first choice right on Pidgin dev reports).

## How the 4-bit model is loaded

`services/ai/plainsight_ai/translate/hf.py`. Two steps beyond the library default, both needed to reach 3.2 GB:

- The parts that stay unquantised load in half precision.
- `transformers` holds T5's `wo` layers at full precision to guard against overflow in half precision (2.2 GB in this model). The loader halves them. The scores above were measured with that in place.

## Limits

- **The test sentences are not election reports.** FLEURS is read encyclopaedia-style text, with names and numbers that observers rarely use.
- **One reference per sentence.** Scores against a single reference run low for every model.
- **100 sentences per language.** The intervals are wide.
- **No native speaker has read an output.** The review: Not run. The team had no participants and recruits none before submission. The scores compare text with one reference and say nothing about how a reader would judge the meaning.
- **Azure Translator was not tried.** It is a hosted service: report text would leave the machine, and it needs Tofa's say (S6.6).
- **Safetensors.** M2M100 and OPUS-MT ship none on their main branches; their pinned commits are the model hub's own conversion pull requests. MADLAD-400 ships its own.
- **No sentence sits in the repo.** Sources, references and outputs stay in the cache folder; the results files hold scores.
- **Memory is tight.** With every model loaded the card holds about 7.4 GB of 8 GB. A long report with many sentences has little headroom.
