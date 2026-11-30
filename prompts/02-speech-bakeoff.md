# Prompt 02: Speech bake-off

**When:** Mon 30 Nov to Tue 1 Dec 2026. **Branch:** `feat/02-speech-bakeoff`.
**Done when:** `eval/bakeoff/RESULTS.md` holds a measured table and names one speech model per language, or states that a language failed.

## Goal

Measure open speech-to-text models on Hausa, Yorùbá, Igbo, Nigerian Pidgin and Nigerian-accented English, on this laptop, and pick a winner per language by numbers and licence. The table goes into the submission as evidence, so the method must be reproducible.

## Read first

`CLAUDE.md`, `docs/ARCHITECTURE.md` (section 4), `docs/SPRINT_PLAN.md` (risks), `data/testset/README.md`.

## Design and security

- Design: none. This prompt builds no UI.
- Security: `docs/SECURITY.md` S5.8, S6.5, S9.3. Load weights from pinned revisions, prefer `safetensors`, keep `trust_remote_code` off.

## Step 0: GPU check

1. Run `nvidia-smi`. Record the GPU model and its VRAM.
2. Create a Python virtual environment under `eval/` and install a PyTorch build with CUDA support for this card. RTX 50-series cards need a recent CUDA build of PyTorch; check the PyTorch install page for the right one.
3. Confirm `torch.cuda.is_available()` and run a 10-second transcription with a small model.

Stop and tell Tofa if the GPU refuses to work. The fallback is CPU with smaller models, and the table must say so.

## Step 1: candidates

A web search on 28 Nov 2026 found the models below. The team has verified none of them. For each one, read the model card and record in `eval/bakeoff/CANDIDATES.md`: source URL, licence of the weights, licence of the training data, languages, size, VRAM need, and whether it stays in or drops out.

| Candidate | Claimed coverage | Where |
| --- | --- | --- |
| Whisper large-v3 (the floor) | ha, yo, en; check ig and pcm | `openai/whisper-large-v3` |
| Meta Omnilingual ASR | 1,600+ languages | `github.com/facebookresearch/omnilingual-asr` |
| SBPN base and large | yo, ha, ig, pcm, Nigerian English | `huggingface.co/ogunlao/SBPN_multilingual_base` |
| NaijaVox 2.0 (Whisper fine-tune) | yo, ha, ig, pcm, Nigerian English | `huggingface.co/Axiveri/NaijaVox-2.0` |
| CLEAR Global w2v-BERT 2.0 models | ha, yo, ig (one model each) | `huggingface.co/CLEAR-Global` |
| KhayaAI w2v-bert-pcm | pcm | `huggingface.co/KhayaAI/w2v-bert-pcm` |
| whisper-pidgin-v1 (LoRA on large-v3-turbo) | pcm | `huggingface.co/michaelodafe/whisper-pidgin-v1` |

Rules:

- Drop any model whose weights or training data carry a non-commercial or unclear licence. Meta's MMS and NLLB-200 are out on that ground unless their cards now say otherwise.
- Drop any model that cannot fit this GPU, after trying half precision.
- Search the model hub once more for newer entries. Add at most two.
- Tell Tofa the total download size before you download.

## Step 2: test clips

Three sources, kept apart in the results:

1. **Public test splits.** FLEURS (`ha_ng`, `yo_ng`, `ig_ng`), Common Voice (Hausa, Yorùbá, Igbo), the Nigerian Pidgin ASR corpus (`asr-nigerian-pidgin/nigerian-pidgin-1.0`), and a Nigerian-accented English set. Check each licence. Some corpora need an account and accepted terms: ask Tofa. Sample 100 clips per language with a fixed seed and save the manifest.
2. **Our clips.** Whatever Bunmi has placed under `data/testset/` by today. These are the cleanest evidence, since no candidate trained on them.
3. **Capture-path clips.** Ask Tofa to record five clips per language through the observer app from prompt 01, or to replay public clips through the phone. The app sends compressed Opus from a phone microphone, and public corpora hold clean 16 kHz read speech. The gap between the two matters.

Caveat to state in the results: several candidates trained on FLEURS or Common Voice, and a fine-tune may have seen a test split. Treat public-split numbers as an upper bound.

Keep downloads in the Hugging Face cache, outside the repo. Commit manifests and results, no audio.

## Step 3: harness

`eval/bakeoff/run.py`, one command, fixed seed.

- One adapter per model behind a single interface: `transcribe(path, language) -> {text, model_id, model_version, seconds}`. Put the adapters in `services/ai` so prompt 03 reuses them.
- Decode each clip with `ffmpeg` to 16 kHz mono first. WebM/Opus and MP4/AAC must both work.
- Metrics per model and language: WER, CER, real-time factor, peak VRAM, load time.
- Text normalisation before scoring: Unicode NFC, lower case, punctuation stripped. Score Yorùbá twice, with tone marks and with tone marks removed, and report both. Keep Hausa hooked letters and Igbo dotted vowels.
- 95% confidence intervals by bootstrap (1,000 resamples).
- Raw outputs to `eval/bakeoff/results/*.json`. The table in `RESULTS.md` comes from those files by script.

## Step 4: decision

Write `eval/bakeoff/RESULTS.md`:

1. The table: model by language, with CER, WER, intervals, speed and VRAM.
2. A proposed winner per language: lowest CER among models that pass the licence rule, fit the GPU and run faster than real time.
3. Twenty worst transcripts per language beside their references, for Bunmi and the native speakers to read.
4. Limits: sample sizes, read speech against spontaneous speech, possible train/test overlap.
5. A proposed bar for "good enough for voice". Tofa and Bunmi set the bar. A language below it keeps typed reports and leaves the voice claims (see the risk table).

## Out of scope

Translation, categorisation, fine-tuning, the FastAPI service itself.

## Acceptance checks

1. `python eval/bakeoff/run.py --help` documents a single command that reproduces the table.
2. `RESULTS.md` regenerates from `results/*.json` byte for byte.
3. `CANDIDATES.md` lists a licence for each model and each test corpus, with a URL.
4. No audio file and no model weight sits in `git status`.
5. A unit test covers the normalisation rules, with Yorùbá and Hausa examples.

## Stop and ask

- Any licence you cannot classify.
- A corpus that needs an account, a form or a fee.
- A candidate that sends audio to a hosted API.

## Finish

Log entry in `docs/AI_ASSISTANCE_LOG.md`. Tofa records the winners in `docs/ARCHITECTURE.md` (sections 4 and 9).
