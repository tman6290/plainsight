# Speech bake-off: candidates and test corpora

Checked on 30 Nov 2026, with a second pass on 22 Dec 2026 (prompt 12), from each model card, dataset card and the model hub's API. Nothing in this file is a measurement: the numbers the cards report are the authors' own. Measured numbers live in `RESULTS.md`.

Rule (prompt 02): a model stays only if its weights and its training data carry a licence that allows commercial use, and it fits an 8 GB GPU in half precision. An unclear licence counts as a fail. Tofa left these calls to the assistant on 30 Nov with one instruction: nothing that could disqualify the team.

"Not verified" marks a fact the check could not read. It does not mean the fact is false.

## 1. Models

| Model | Source | Weights licence | Training data and licence | Languages claimed | Size (parameters, weight file) | VRAM need | Status |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Whisper large-v3 | https://huggingface.co/openai/whisper-large-v3 at `06f233fe06e7` | Apache-2.0 (hub tag) | Not itemised on the card: OpenAI publishes no per-source list. Not verified beyond that. The prompt names this model as the floor. | ha, yo, en. No Igbo token, no Pidgin token. | 1.54 billion, `model.safetensors` 3.1 GB | Measured in `RESULTS.md` | **In.** The floor. |
| Whisper large-v3-turbo | https://huggingface.co/openai/whisper-large-v3-turbo at `41f01f3fe87f` | MIT (hub tag) | As above | ha, yo, en. No Igbo token, no Pidgin token. | 809 million, `model.safetensors` 1.6 GB | Measured | **In.** Also the base of whisper-pidgin-v1. |
| Meta Omnilingual ASR, CTC 300M | Code: https://github.com/facebookresearch/omnilingual-asr . Weights in `transformers` format: https://huggingface.co/hf-audio/omniasr-ctc-300m-v2 at `fb9c4942543c` | Apache-2.0 for code and models (README, licence section; hub tag) | Meta's Omnilingual ASR Corpus is CC-BY-4.0 (README). The full training mix is not verified. | 1,600+, with `hau_Latn`, `yor_Latn`, `ibo_Latn`, `pcm_Latn`, `eng_Latn` in the supported list | 325 million, 1.3 GB | About 2 GB (README, on an A100) | **In.** |
| Meta Omnilingual ASR, CTC 1B | https://huggingface.co/hf-audio/omniasr-ctc-1b-v2 at `9e5b822cfca5` | Apache-2.0 | As above | As above | 975 million, 3.9 GB | About 3 GB (README) | **In.** |
| Meta Omnilingual ASR, CTC 3B and 7B, LLM 3B and 7B | Same repo | Apache-2.0 | As above | As above | 3.1 to 7.8 billion, 12 to 30 GB | 8 to 17 GB (README) | **Out: do not fit 8 GB.** |
| Meta Omnilingual ASR, LLM 300M and 1B | https://huggingface.co/hf-audio/omniasr-llm-300m-v2 at `5f8ae505a487` and https://huggingface.co/hf-audio/omniasr-llm-1b-v2 at `c1cfc34cf1a3` | Apache-2.0 (hub tag) | As above | As above. The language goes into the prompt. | 1.6 and 2.3 billion; one `model.safetensors` each, 6.55 and 9.15 GB | About 5 and 6 GB (README) | **1B scored, 22 Dec 2026** (`RESULTS.md`). It loads with the installed `transformers` 5.24.1, from safetensors, without remote code, and peaks at 4.6 GB of VRAM. **Not shipped** (Tofa, 24 Dec 2026): it needs a GPU, and the hosted demo has none. **300M not run:** Tofa kept its 6.55 GB off a metered connection. |
| SBPN multilingual base and large | https://huggingface.co/ogunlao/SBPN_multilingual_base , `_large` | **CC-BY-NC-SA-4.0.** The card says "research purposes only". | NaijaVoices and AfriSpeech-200 among others, both non-commercial | yo, ha, ig, pcm, en | 120 and 600 million | Would fit | **Out: non-commercial licence.** |
| NaijaVox 2.0 | https://huggingface.co/Axiveri/NaijaVox-2.0 at `22b94de94e59` | Apache-2.0 (hub tag) | FLEURS (CC-BY-4.0), nigerian-pidgin-1.0 (CC-BY-4.0), BibleTTS Hausa (CC-BY-SA-4.0), WaxalNLP (CC-BY-SA-4.0 and CC-BY-4.0), IroyinSpeech repack (CC-BY-4.0 tag), and two repacks by `benjaminogbonna` with an Apache-2.0 tag whose upstream source the cards do not state | yo, ha, ig, pcm, en, with added `<\|ig\|>` and `<\|pcm\|>` tokens | 1.54 billion, 3.1 GB | As Whisper large-v3 | **Out: licence chain not verified** (decided 30 Nov, `docs/RED_LINES.md`, merge check 5). Not downloaded, not measured. It may return if its authors document the sources. |
| CLEAR Global w2v-BERT 2.0, Hausa | https://huggingface.co/CLEAR-Global/w2v-bert-2.0-clearglobal-hausa-asr-1.0.0 | CC-BY-SA-4.0 | TWB Voice 1.0: gated, licence tag "other", terms unreadable without an account | ha | 606 million, 2.4 GB | Would fit | **Out: training-data licence unreadable.** Reading it needs an account. |
| CLEAR Global w2v-BERT 2.0, Yorùbá and Igbo | https://huggingface.co/CLEAR-Global/w2v-bert-2.0-yoruba_naijavoices_500h , `-igbo_naijavoices_500h` | MIT (hub tag) | NaijaVoices, CC-BY-NC-SA-4.0 | yo, ig | 606 million each | Would fit | **Out: non-commercial training data.** |
| KhayaAI w2v-bert-pcm | https://huggingface.co/KhayaAI/w2v-bert-pcm at `3c4e29cfdcd9` | Apache-2.0. The card says commercial use is permitted. | "Read speech derived from religious texts". The card names no dataset. | pcm | 606 million, 2.4 GB | About 1.2 GB (estimate) | **Out: training data not named** (decided 30 Nov, same rule). Not downloaded, not measured. |
| whisper-pidgin-v1 | https://huggingface.co/michaelodafe/whisper-pidgin-v1 at `a27e168161a2` | MIT | nigerian-pidgin-1.0 (CC-BY-4.0) and the author's combined set (CC-BY-4.0 tag) | pcm | 26 MB LoRA adapter on Whisper large-v3-turbo | As turbo | **In.** It trained on the Pidgin corpus's training split. |
| Ohun STT v3.1 (22 Dec) | https://huggingface.co/apabiekun/ohun-stt-v3.1 at `d732dcfc0e72` | **CC-BY-SA-4.0** | WaZoBiaSpeech (Africanvoice), nigerian-pidgin-1.0 and FLEURS, listed as CC-BY-4.0. The datasets' own pages were not checked. | ha, yo, ig, pcm | Whisper large-v3-turbo fine-tune, `model.safetensors` 3.2 GB | Not checked | **Out: share-alike weights**, not on the permissive list. The card claims WER on FLEURS test of 22.1 (Hausa), 38.0 (Igbo) and 34.8 (Yorùbá; 28.9 without tones). It trained on FLEURS's own training split, so that score flatters it. Not downloaded, not measured. |
| Dynamic ASR (22 Dec) | https://huggingface.co/Modularcomputing/dynamic-asr at `88d788713b97` | **CC-BY-SA-4.0** | WAXAL, Open.Bible, FLEURS and others, part of it CC-BY-SA-4.0 | ha, yo, ig, pcm, en | Fine-tune of Omnilingual CTC 1B v2, `model.pt` 1.95 GB | Not checked | **Out: share-alike weights, and `.pt` files only** (S6.5 asks for safetensors). The card claims WER on 40 WAXAL test clips per language of 31.5 (Igbo), 35.5 (Yorùbá) and 25.3 (Hausa), against 45.6, 40.1 and 31.7 for the stock model. It trained on FLEURS. Its authors call it experimental. Not downloaded, not measured. |
| yecsASR-omni-llm (22 Dec) | https://huggingface.co/LyngualLabs/yecsASR-omni-llm at `59bd0e033e61` | **NOODL-1.0** (hub tag "other") | YECS Corpus, NOODL-1.0 | Yorùbá and English, code-switched | About 1.63 billion, `model.pt` 6.5 GB | Not checked | **Out: licence not on the permissive list, and a `.pt` file only.** The card claims WER 16.2 on its own test set. Not downloaded, not measured. |
| obum-whisper-medium-nigerian-pidgin (added) | https://huggingface.co/Mansa-Labs/obum-whisper-medium-nigerian-pidgin at `a111adbc2488` | CC-BY-4.0 | nigerian-pidgin-1.0 only (CC-BY-4.0) | pcm | 764 million, 3.1 GB | About 1.5 GB (estimate) | **In.** Added by the hub search: the cleanest data chain of the Pidgin models. |

Hub search of 30 Nov (`hausa`, `yoruba`, `igbo`, `pidgin`, `naija`, `nigerian`, speech-recognition models by downloads) found one model to add (the last row). Others looked strong and failed the rule: the `Africanvoice/african_voices_*` Whisper fine-tunes (training data private), `NCAIR1/*-ASR` (gated, licence "other"), and the MMS-1B adapters (CC-BY-NC-4.0).

No candidate sends audio to a hosted API. Each runs on the laptop.

### How the models load (S6.5)

- Each model the service may load has its full commit hash in `services/ai/plainsight_ai/asr/registry.py`. A candidate nobody has picked yet has its hash in `eval/bakeoff/candidates.py`; the service cannot load it.
- Each loads from `safetensors` files, with `use_safetensors=True` and `trust_remote_code=False`.
- `RESULTS.md`, section 7, lists a SHA-256 for each weight file the run loaded.

## 2. Test corpora

| Corpus | Source | Licence | Access | Used for | Status |
| --- | --- | --- | --- | --- | --- |
| FLEURS | https://huggingface.co/datasets/google/fleurs at `70bb2e84b976` | CC-BY-4.0 | Open, no account | ha (`ha_ng`), yo (`yo_ng`), ig (`ig_ng`): test split, 100 clips each, seed 20261130 | **In.** |
| Nigerian Pidgin ASR corpus 1.0 | https://huggingface.co/datasets/asr-nigerian-pidgin/nigerian-pidgin-1.0 at `87c615091844` | CC-BY-4.0 | Open, no account | pcm: test split, 100 clips | **In.** |
| Common Voice (Hausa, Yorùbá, Igbo) | Mozilla Data Collective, https://datacollective.mozillafoundation.org . The copy on the model hub is empty since October 2025. | Reported as CC0-1.0; not verified, the pages need a browser session | **Needs an account and accepted terms.** | ha, yo, ig | **Not used** (decided 30 Nov). FLEURS covers the same three languages without an account. |
| nigerian_accented_english_dataset | https://huggingface.co/datasets/benjaminogbonna/nigerian_accented_english_dataset | Apache-2.0 tag by the repackager. The upstream source is not stated. | Open | en, Nigerian accent: 341 test clips | **Out: provenance unclear** (decided 30 Nov, same rule). |
| AfriSpeech-200 | https://huggingface.co/datasets/intronhealth/afrispeech-200 | CC-BY-NC-SA-4.0 | Gated, manual approval | en, Nigerian accents | **Out: non-commercial and gated.** |
| NaijaVoices | https://huggingface.co/datasets/naijavoices/naijavoices-dataset | CC-BY-NC-SA-4.0 | Gated | ha, yo, ig | **Out: non-commercial and gated.** |
| FLEURS `en_us` | As FLEURS | CC-BY-4.0 | Open | en (`en_us`), American accent: test split, 100 clips | **In, as a stand-in.** It shows a model handles English. It does not measure Nigerian-accented English. |
| Our clips (`data/testset`) | Bunmi's recordings | Speaker consent, see `data/testset/README.md`. No row allows publication. | Local | ha (2), yo (3), ig (2) | **In since 22 Dec, for local models only.** `--testset` names the folder with the full manifest: the public copy withholds the reference transcripts. A native speaker's check of them, and more clips: Not run. The team had no participants and recruits none before submission. |
| Capture-path clips | Tofa, through the observer app | Team's own | Local | Five per language planned | **None, final:** the team records no more clips before the submission. Stand-in: each public clip re-encoded as WebM/Opus at 24 kbit/s, the app's own setting. |

No Nigerian-accented English test set passed the licence rule. The English rows in `RESULTS.md` come from American-accented FLEURS clips and overstate what observers will get. The team has no English clip to close that gap. More clips: Not run. The team had no participants and recruits none before submission.

## 3. Train and test overlap

Treat each public-split number as an upper bound.

- Whisper and Omnilingual ASR: the check did not establish whether either saw FLEURS or the Pidgin corpus in training. Assume they may have.
- whisper-pidgin-v1 and obum-whisper-medium trained on the training split of nigerian-pidgin-1.0. The test split holds the same kind of speech: read news sentences from a small group of young speakers.
- The team's own clips are the only test no candidate has seen.

## 4. Attribution

- FLEURS: Google, CC-BY-4.0, https://huggingface.co/datasets/google/fleurs .
- Nigerian Pidgin ASR corpus 1.0: its authors, CC-BY-4.0, https://huggingface.co/datasets/asr-nigerian-pidgin/nigerian-pidgin-1.0 .
- No audio and no sentence from either corpus sits in this repo. `manifests/*.jsonl` names each sampled clip by its place in the corpus and a SHA-256 of its audio.
- Reason for keeping the sentences out: the Pidgin corpus is read news. Its sentences name real politicians and parties and repeat allegations about named people (21 of the 100 sampled sentences matched a word list of parties, offices and election terms). `docs/RED_LINES.md` keeps real parties and accusations against named people out of the project's files.
