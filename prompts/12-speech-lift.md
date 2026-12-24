# Prompt 12: Raise the Yorùbá and Igbo speech scores

**When:** after `chore/11-azure-deploy` is merged (done, 22 Dec). **Branch:** `chore/12-speech-lift`.
**Done when:** `eval/bakeoff/RESULTS.md` holds a row per new candidate for Hausa, Yorùbá and Igbo, Tofa has picked the provider per language from those rows, and `docs/MODEL_CARD.md` and `docs/EVALUATION_REPORT.md` carry the new numbers and their limits.

Written by the Claude app on Tue 22 Dec 2026 from web research of that day. It ran nothing: no model, no Azure call. Check each claim below against its source before you build on it.

Read `eval/bakeoff/CANDIDATES.md`, `eval/bakeoff/README.md`, `eval/stt-bench/README.md`, `docs/RED_LINES.md` and `docs/SECURITY.md` (S6) first.

## Where speech stands

| Language | Public read speech (FLEURS, 100 clips), WER | Team's clips, WER |
| --- | --- | --- |
| Hausa | 25.4% | 53% |
| Yorùbá | 54.2% (34.1% with tone marks removed) | 84% |
| Igbo | 45.0% | 74% |

Model: Omnilingual ASR CTC 1B v2. On the team's clips the translator then withholds each Yorùbá output and most Igbo outputs, so triage abstains. Speech is the first link and the weakest.

## Hard limits for this prompt

- The team's recordings carry `consent_public = no`. None goes to Azure or to any other third-party service. Azure is scored on public FLEURS clips only.
- No sentence from a public corpus enters git. Results hold counts.
- Permissive licences only, safetensors only, `trust_remote_code=False` (S6.5). A candidate that breaks one of these stops the step. Ask Tofa.
- Create no Azure resource before Tofa says yes.

## Step 1: Omnilingual ASR, LLM variants (local, Apache-2.0)

`CANDIDATES.md` lists these as "not run". Meta's table gives `omniASR_LLM_1B_v2` 2.28 billion parameters, an 8.5 GiB download and about 6 GiB of VRAM, and `omniASR_LLM_300M_v2` about 5 GiB. Both should fit the 8 GB laptop GPU, one model at a time. Real-time factor about 0.09 on an A100, against 0.002 for the CTC model: expect about 40 times slower, still faster than real time.

- Find out how each loads. Meta ships `.pt` files for its own `omnilingual-asr` package (fairseq2). The models in use come from a `transformers` port with safetensors (`hf-audio/omniasr-ctc-1b-v2`). Look for the same kind of port of the LLM variants. If none exists, stop and tell Tofa: the choice is a recorded exception to S6.5 for one Apache-2.0 model from Meta's own host, or no LLM variant.
- Check that the package and its dependencies install on Python 3.15 for Windows with permissive licences (`scripts/licence_audit_python.py`).
- Add each as a candidate with a pinned revision, pass the language (`yor_Latn`, `ibo_Latn`, `hau_Latn`), and run the bake-off for `ha`, `yo`, `ig` on the same manifests and both encodings.
- Report VRAM beside the Pidgin and English models: the service must still hold what it needs at once.

## Step 2: Azure LLM Speech on public clips

Microsoft's language table (read 20 Dec 2026) lists `yo-NG`, `ig-NG` and `ha-NG` under "Azure LLM Speech transcription" and not under plain fast transcription. `apps/api/src/services/stt/azure.ts` already calls that mode (API version `2025-10-15`, `enhancedMode`). It has never made a live call.

Tofa does first:

```
az provider show -n Microsoft.CognitiveServices --query registrationState
```

Labs told two other teams on 21 Dec that the provider is registered. If the answer is not `Registered`, post the request in #help-and-support.

Then:

- Propose the Speech resource (region, tier, cost) and wait for Tofa's go-ahead. Confirm the region serves LLM Speech: an unsupported one answers "Enhanced mode is currently not supported yet". Record which region the audio reaches.
- Export the bake-off's FLEURS sample (100 clips per language, seed 20261130) to a gitignored folder in the layout `eval/stt-bench` reads, as WebM/Opus at 24 kbit/s, with references. Nothing from it enters git.
- Run `npm run stt:bench -- --clips <that folder>` with the key set. The run puts local and Azure side by side on the same clips.
- Note the cost of the run from the Azure portal.
- Optional, same clips: LLM Speech also has a `translate` task with `targetLanguage: en`. Score it against MADLAD-400 on these clips with the translation harness. Yorùbá translation is at chrF++ 31 on clean text, so a gain here may matter more than the transcript.

Azure stays off by default whatever the score. A deployment that turns it on sends each observer's voice to Microsoft outside Nigeria. That is Tofa's decision, and `docs/SAFETY_AND_LIMITATIONS.md` must state it.

## Step 3: candidates checked and left out on 22 Dec

Record these in `CANDIDATES.md`. Do not download them unless Tofa relaxes the rule.

| Model | What it claims | Why it is out |
| --- | --- | --- |
| `apabiekun/ohun-stt-v3.1` (Whisper large-v3-turbo fine-tune, safetensors) | FLEURS test WER: Hausa 22.1, Igbo 38.0, Yorùbá 34.8 (28.9 without tones) | Weights are CC BY-SA 4.0 (share-alike, not on the permissive list). It trained on FLEURS, so its FLEURS score flatters it. |
| `Modularcomputing/dynamic-asr` (fine-tune of Omnilingual CTC 1B v2) | WAXAL test WER: Igbo 31.5, Yorùbá 35.5, Hausa 25.3, against 45.6, 40.1 and 31.7 for the stock model | Weights are CC BY-SA 4.0 and ship as `.pt`. Trained on FLEURS. Labelled experimental. |
| `LyngualLabs/yecsASR-omni-llm` (Yorùbá and English code-switching) | WER 16.2 on its own test set | NOODL-1.0 licence, `.pt` weights. |

Question for Tofa: the two CC BY-SA models are downloaded at run time and not redistributed. Does he want one scored as a comparison row, marked ineligible? The team's own clips are the only fair test for them.

## Step 4: score fairly

`docs/MODEL_CARD.md` says tone marks cost 11 to 17 points of WER on the Yorùbá clips and hooked letters 5 to 6 on Hausa, and that the scorer has no fold for hooked letters. Add a "marks folded" row for Hausa beside the Yorùbá one, in `normalise.py` and in its TypeScript port, with tests. Report both forms. Do not replace the strict score.

## Step 5: decide and switch

Show Tofa one table: candidate by language, FLEURS clean and Opus, the team's clips (local candidates only), time per clip, VRAM, licence. He picks. Then update `registry.py`, rerun `eval/run_all.py`, the translation comparison and the pipeline run, and bring the model card, the evaluation report and the README numbers into line.

## For Tofa and Bunmi, by hand

- A native speaker checks the Yorùbá and Igbo reference transcripts. Unchecked references put their own errors into every score above.
- More clips. Two or three per language is a smoke test. Ask each speaker whether a recording may go to a transcription service; record the answer in `manifest.csv`.

## Out of scope

Training or fine-tuning a speech model. Any model at 3B or above. Sending a team recording off the laptop.

## Finish

Entry in `docs/AI_ASSISTANCE_LOG.md`. A decisions-log entry in `docs/ARCHITECTURE.md`, section 9, for the provider picked per language.
