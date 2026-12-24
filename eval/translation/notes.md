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
