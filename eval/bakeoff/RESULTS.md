# Speech bake-off results

Built by `eval/bakeoff/report.py` from `eval/bakeoff/results/*.json`. Do not edit by hand:
run `python eval/bakeoff/run.py --report-only`. The prose in sections 5 and 6 comes from
`eval/bakeoff/notes.md`.

## 1. Setup

- GPU: NVIDIA GeForce RTX 5070 Laptop GPU. Device: cuda. Precision: float16.
- Decoding: greedy, 15 s windows cut at pauses, greedy, 30 s windows. No language model, no beam search.
- Library versions: {"python": "3.15.0", "torch": "2.14.1+cu130", "transformers": "5.24.1"}.
- Sampling seed: 20261130. Bootstrap: 1,000 resamples, 95% percentile interval.
- CER and WER are corpus-level: total edits over total reference length, after the
  normalisation in `normalise.py` (NFC, lower case, punctuation stripped).
- RTF is model time over audio time, one clip at a time. Below 1 is faster than real time.
  Decoding with ffmpeg sits outside the timing.
- Peak VRAM is PyTorch's peak allocation for the model across all of its runs, weights
  included. The CUDA context adds a few hundred MB on top.
- Eligible means: licence cleared in `CANDIDATES.md`, ran on the GPU, faster than real time.

## 2. Tables

### Hausa (`ha`)

**Source `fleurs`, clean clips as published**

| Model | n | CER % [95% CI] | WER % [95% CI] | CER %, marks folded | WER %, marks folded | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | --- | --- | ---: | ---: | ---: | --- | --- |
| `omniasr-ctc-1b` | 100 | 10.7 [8.1, 14.0] | 30.6 [27.1, 34.7] | 9.9 [7.2, 13.2] | 27.3 [23.8, 31.3] | 0.006 | 2085 | 5.9 | model decides | yes |
| `omniasr-ctc-300m` | 100 | 11.8 [9.4, 14.9] | 37.4 [33.9, 41.7] | 11.0 [8.6, 14.1] | 34.9 [31.3, 38.9] | 0.003 | 844 | 4.0 | model decides | yes |
| `omniasr-llm-1b` | 100 | 17.3 [11.7, 23.3] | 34.0 [26.9, 41.1] | 16.4 [10.9, 22.3] | 30.2 [23.0, 37.2] | 0.120 | 4594 | 13.4 | hau_Latn | yes |
| `whisper-large-v3` | 100 | 29.3 [27.0, 31.8] | 86.1 [83.6, 88.5] | 28.7 [26.4, 31.2] | 85.2 [82.8, 87.7] | 0.065 | 3237 | 5.9 | <\|ha\|> | yes |
| `whisper-large-v3-turbo` | 100 | 107.6 [66.9, 162.9] | 152.5 [111.1, 209.3] | 105.6 [66.0, 161.2] | 152.1 [110.6, 208.8] | 0.036 | 1624 | 2.1 | <\|ha\|> | yes |

**Source `fleurs`, the same clips as WebM/Opus at 24 kbit/s**

| Model | n | CER % [95% CI] | WER % [95% CI] | CER %, marks folded | WER %, marks folded | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | --- | --- | ---: | ---: | ---: | --- | --- |
| `omniasr-ctc-1b` | 100 | 11.0 [8.3, 14.5] | 30.8 [27.2, 35.2] | 10.2 [7.4, 13.7] | 27.5 [23.8, 31.7] | 0.006 | 2085 | 5.9 | model decides | yes |
| `omniasr-ctc-300m` | 100 | 12.2 [9.8, 15.3] | 38.8 [35.1, 43.1] | 11.3 [8.9, 14.5] | 36.0 [32.4, 40.3] | 0.003 | 844 | 4.0 | model decides | yes |
| `omniasr-llm-1b` | 100 | 15.4 [10.1, 21.1] | 31.2 [25.5, 37.4] | 14.5 [9.3, 20.2] | 27.4 [21.8, 33.5] | 0.118 | 4594 | 13.4 | hau_Latn | yes |
| `whisper-large-v3` | 100 | 29.7 [27.2, 32.7] | 86.5 [83.9, 89.3] | 29.2 [26.6, 32.2] | 85.9 [83.3, 88.8] | 0.063 | 3238 | 5.9 | <\|ha\|> | yes |
| `whisper-large-v3-turbo` | 100 | 63.2 [43.4, 89.2] | 121.3 [99.2, 149.9] | 62.6 [42.8, 88.3] | 120.8 [98.8, 149.5] | 0.029 | 1624 | 2.1 | <\|ha\|> | yes |

**Source `testset`, the team's own natural-speech clips, references not checked by a native speaker**

| Model | n | CER % [95% CI] | WER % [95% CI] | CER %, marks folded | WER %, marks folded | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | --- | --- | ---: | ---: | ---: | --- | --- |
| `omniasr-llm-1b` | 2 | 11.7 [7.0, 16.3] | 29.0 [16.0, 40.9] | 10.5 [6.5, 14.5] | 24.9 [13.6, 35.2] | 0.157 | 4594 | 13.4 | hau_Latn | yes |
| `omniasr-ctc-1b` | 2 | 17.9 [13.1, 22.7] | 52.7 [46.9, 58.0] | 16.6 [11.7, 21.5] | 47.9 [40.7, 54.5] | 0.005 | 2076 | 6.4 | model decides | yes |
| `omniasr-ctc-300m` | 2 | 24.9 [24.5, 25.4] | 74.0 [65.9, 82.7] | 24.1 [22.8, 25.4] | 72.2 [65.9, 79.0] | 0.002 | 835 | 3.3 | model decides | yes |
| `whisper-large-v3` | 2 | 33.9 [33.3, 34.4] | 78.1 [76.5, 79.5] | 33.1 [31.7, 34.4] | 78.1 [76.5, 79.5] | 0.082 | 3300 | 2.8 | <\|ha\|> | yes |
| `whisper-large-v3-turbo` | 2 | 154.7 [123.3, 186.5] | 194.7 [136.4, 258.0] | 155.2 [123.3, 187.7] | 194.7 [136.4, 258.0] | 0.027 | 1624 | 1.6 | <\|ha\|> | yes |

### Yorùbá (`yo`)

**Source `fleurs`, clean clips as published**

| Model | n | CER % [95% CI] | WER % [95% CI] | CER %, no tone marks | WER %, no tone marks | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | --- | --- | ---: | ---: | ---: | --- | --- |
| `omniasr-ctc-1b` | 100 | 17.8 [16.0, 19.9] | 54.3 [50.3, 58.8] | 9.3 [8.4, 10.4] | 33.9 [31.2, 36.9] | 0.006 | 2085 | 5.9 | model decides | yes |
| `omniasr-llm-1b` | 100 | 20.5 [17.5, 24.6] | 51.9 [46.3, 58.9] | 10.0 [7.9, 13.2] | 29.7 [25.6, 35.1] | 0.117 | 4594 | 13.4 | yor_Latn | yes |
| `omniasr-ctc-300m` | 100 | 20.7 [18.9, 22.7] | 61.0 [57.4, 65.2] | 11.5 [10.5, 12.7] | 41.0 [38.3, 44.2] | 0.003 | 844 | 4.0 | model decides | yes |
| `whisper-large-v3-turbo` | 100 | 47.6 [42.3, 55.6] | 105.2 [101.1, 109.9] | 33.3 [28.2, 42.1] | 91.1 [86.8, 96.0] | 0.033 | 1624 | 2.1 | <\|yo\|> | yes |
| `whisper-large-v3` | 100 | 49.3 [46.3, 52.6] | 99.9 [97.2, 102.8] | 34.0 [31.1, 37.7] | 89.0 [86.5, 91.6] | 0.074 | 3300 | 5.9 | <\|yo\|> | yes |

**Source `fleurs`, the same clips as WebM/Opus at 24 kbit/s**

| Model | n | CER % [95% CI] | WER % [95% CI] | CER %, no tone marks | WER %, no tone marks | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | --- | --- | ---: | ---: | ---: | --- | --- |
| `omniasr-ctc-1b` | 100 | 18.3 [16.4, 20.6] | 55.3 [51.1, 60.0] | 9.6 [8.6, 10.9] | 34.8 [32.1, 38.0] | 0.006 | 2085 | 5.9 | model decides | yes |
| `omniasr-llm-1b` | 100 | 19.6 [17.1, 22.1] | 51.7 [46.4, 57.5] | 8.8 [7.6, 10.0] | 28.3 [25.1, 31.9] | 0.112 | 4594 | 13.4 | yor_Latn | yes |
| `omniasr-ctc-300m` | 100 | 20.9 [19.1, 22.9] | 60.8 [57.3, 64.8] | 11.7 [10.6, 12.9] | 40.9 [37.9, 44.0] | 0.003 | 844 | 4.0 | model decides | yes |
| `whisper-large-v3` | 100 | 49.6 [46.6, 52.8] | 99.5 [97.1, 102.1] | 34.3 [31.3, 38.0] | 88.8 [86.4, 91.7] | 0.074 | 3300 | 5.9 | <\|yo\|> | yes |
| `whisper-large-v3-turbo` | 100 | 62.5 [49.2, 78.5] | 110.5 [103.8, 120.3] | 47.6 [34.1, 64.1] | 96.6 [89.6, 106.2] | 0.036 | 1624 | 2.1 | <\|yo\|> | yes |

**Source `testset`, the team's own natural-speech clips, references not checked by a native speaker**

| Model | n | CER % [95% CI] | WER % [95% CI] | CER %, no tone marks | WER %, no tone marks | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | --- | --- | ---: | ---: | ---: | --- | --- |
| `omniasr-llm-1b` | 3 | 30.8 [23.0, 41.0] | 63.4 [51.2, 78.8] | 23.4 [17.6, 30.2] | 53.8 [43.8, 64.8] | 0.233 | 4594 | 13.4 | yor_Latn | yes |
| `omniasr-ctc-1b` | 3 | 43.8 [33.6, 54.5] | 84.5 [73.6, 95.3] | 33.1 [25.1, 42.1] | 74.8 [63.2, 87.0] | 0.006 | 2076 | 6.4 | model decides | yes |
| `omniasr-ctc-300m` | 3 | 45.2 [37.8, 54.6] | 90.2 [85.6, 96.9] | 33.6 [29.4, 39.8] | 80.2 [74.6, 88.1] | 0.003 | 835 | 3.3 | model decides | yes |
| `whisper-large-v3` | 3 | 73.3 [51.3, 107.8] | 111.9 [77.1, 157.5] | 65.5 [38.2, 99.1] | 104.9 [74.1, 149.7] | 0.124 | 3300 | 2.8 | <\|yo\|> | yes |
| `whisper-large-v3-turbo` | 3 | 150.8 [122.8, 189.7] | 227.2 [211.9, 242.0] | 149.5 [122.6, 184.7] | 225.8 [211.9, 238.9] | 0.047 | 1624 | 1.6 | <\|yo\|> | yes |

### Igbo (`ig`)

**Source `fleurs`, clean clips as published**

| Model | n | CER % [95% CI] | WER % [95% CI] | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | ---: | ---: | ---: | --- | --- |
| `omniasr-llm-1b` | 100 | 14.1 [11.2, 17.8] | 35.1 [30.8, 40.0] | 0.115 | 4594 | 13.4 | ibo_Latn | yes |
| `omniasr-ctc-1b` | 100 | 15.0 [13.1, 17.1] | 47.5 [43.7, 51.4] | 0.006 | 2085 | 5.9 | model decides | yes |
| `omniasr-ctc-300m` | 100 | 18.0 [15.6, 20.4] | 54.3 [50.5, 58.3] | 0.003 | 844 | 4.0 | model decides | yes |
| `whisper-large-v3` | 100 | 41.6 [38.3, 45.7] | 92.6 [90.3, 95.0] | 0.086 | 3300 | 5.9 | model decides | yes |
| `whisper-large-v3-turbo` | 100 | 77.3 [51.2, 114.3] | 127.7 [97.4, 173.1] | 0.036 | 1624 | 2.1 | model decides | yes |

**Source `fleurs`, the same clips as WebM/Opus at 24 kbit/s**

| Model | n | CER % [95% CI] | WER % [95% CI] | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | ---: | ---: | ---: | --- | --- |
| `omniasr-llm-1b` | 100 | 12.9 [10.8, 15.5] | 33.9 [30.1, 38.1] | 0.113 | 4594 | 13.4 | ibo_Latn | yes |
| `omniasr-ctc-1b` | 100 | 15.4 [13.4, 17.8] | 47.8 [44.1, 51.9] | 0.006 | 2085 | 5.9 | model decides | yes |
| `omniasr-ctc-300m` | 100 | 18.6 [16.3, 21.1] | 55.6 [51.7, 59.8] | 0.003 | 844 | 4.0 | model decides | yes |
| `whisper-large-v3` | 100 | 50.0 [40.6, 66.9] | 98.4 [91.3, 112.1] | 0.095 | 3300 | 5.9 | model decides | yes |
| `whisper-large-v3-turbo` | 100 | 98.8 [60.6, 145.5] | 168.4 [113.0, 232.9] | 0.035 | 1624 | 2.1 | model decides | yes |

**Source `testset`, the team's own natural-speech clips, references not checked by a native speaker**

| Model | n | CER % [95% CI] | WER % [95% CI] | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | ---: | ---: | ---: | --- | --- |
| `omniasr-llm-1b` | 2 | 20.3 [12.8, 22.7] | 45.8 [25.7, 51.7] | 0.191 | 4594 | 13.4 | ibo_Latn | yes |
| `omniasr-ctc-1b` | 2 | 30.0 [28.0, 36.0] | 74.2 [69.2, 91.4] | 0.005 | 2084 | 6.4 | model decides | yes |
| `omniasr-ctc-300m` | 2 | 33.7 [33.5, 33.8] | 80.0 [79.2, 82.9] | 0.002 | 843 | 3.3 | model decides | yes |
| `whisper-large-v3` | 2 | 40.1 [39.2, 42.7] | 85.8 [81.7, 100.0] | 0.086 | 3300 | 2.8 | model decides | yes |
| `whisper-large-v3-turbo` | 2 | 85.5 [70.7, 90.3] | 97.4 [96.7, 100.0] | 0.017 | 1624 | 1.6 | model decides | yes |

### Nigerian Pidgin (`pcm`)

**Source `pidgin1`, clean clips as published**

| Model | n | CER % [95% CI] | WER % [95% CI] | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | ---: | ---: | ---: | --- | --- |
| `whisper-pidgin-v1` | 100 | 9.6 [8.2, 11.2] | 21.7 [19.0, 24.5] | 0.037 | 1621 | 2.8 | <\|en\|> | yes |
| `obum-whisper-medium-pcm` | 100 | 9.9 [8.4, 11.4] | 21.2 [18.3, 23.9] | 0.076 | 1646 | 6.2 | <\|en\|> | yes |
| `omniasr-ctc-1b` | 100 | 18.8 [17.0, 20.5] | 45.3 [41.7, 48.7] | 0.009 | 2274 | 8.0 | model decides | yes |
| `omniasr-ctc-300m` | 100 | 24.7 [22.8, 26.9] | 61.7 [58.0, 65.7] | 0.005 | 1033 | 2.2 | model decides | yes |
| `whisper-large-v3` | 100 | 26.9 [24.0, 29.7] | 53.3 [49.3, 57.4] | 0.094 | 3300 | 5.9 | <\|en\|> | yes |
| `whisper-large-v3-turbo` | 100 | 27.9 [24.9, 30.7] | 56.2 [51.6, 60.7] | 0.036 | 1624 | 2.1 | <\|en\|> | yes |

**Source `pidgin1`, the same clips as WebM/Opus at 24 kbit/s**

| Model | n | CER % [95% CI] | WER % [95% CI] | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | ---: | ---: | ---: | --- | --- |
| `whisper-pidgin-v1` | 100 | 9.7 [8.3, 11.3] | 21.6 [18.9, 24.4] | 0.036 | 1621 | 2.8 | <\|en\|> | yes |
| `obum-whisper-medium-pcm` | 100 | 10.0 [8.5, 11.5] | 21.0 [18.2, 23.7] | 0.076 | 1647 | 6.2 | <\|en\|> | yes |
| `omniasr-ctc-1b` | 100 | 19.5 [17.6, 21.3] | 46.3 [42.7, 49.8] | 0.009 | 2274 | 8.0 | model decides | yes |
| `omniasr-ctc-300m` | 100 | 25.0 [23.2, 27.0] | 62.0 [58.3, 66.0] | 0.005 | 1033 | 2.2 | model decides | yes |
| `whisper-large-v3-turbo` | 100 | 27.3 [24.5, 30.2] | 54.9 [50.7, 59.3] | 0.036 | 1624 | 2.1 | <\|en\|> | yes |
| `whisper-large-v3` | 100 | 27.3 [24.8, 30.0] | 53.2 [49.3, 57.1] | 0.093 | 3300 | 5.9 | <\|en\|> | yes |

### English (`en`)

**Source `fleurs`, clean clips as published**

| Model | n | CER % [95% CI] | WER % [95% CI] | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | ---: | ---: | ---: | --- | --- |
| `whisper-large-v3` | 100 | 1.9 [1.3, 2.4] | 4.8 [3.6, 6.0] | 0.083 | 3231 | 5.9 | <\|en\|> | yes |
| `whisper-large-v3-turbo` | 100 | 2.1 [1.5, 2.7] | 4.9 [3.8, 6.2] | 0.030 | 1621 | 2.1 | <\|en\|> | yes |
| `omniasr-ctc-1b` | 100 | 3.6 [3.0, 4.3] | 11.7 [9.6, 13.6] | 0.007 | 2158 | 8.0 | model decides | yes |
| `omniasr-ctc-300m` | 100 | 6.2 [5.3, 7.1] | 18.8 [16.1, 21.2] | 0.004 | 917 | 2.2 | model decides | yes |

**Source `fleurs`, the same clips as WebM/Opus at 24 kbit/s**

| Model | n | CER % [95% CI] | WER % [95% CI] | RTF | Peak VRAM, MB | Load, s | Decoded as | Eligible |
| --- | ---: | --- | --- | ---: | ---: | ---: | --- | --- |
| `whisper-large-v3` | 100 | 1.9 [1.4, 2.5] | 4.9 [3.6, 6.1] | 0.082 | 3231 | 5.9 | <\|en\|> | yes |
| `whisper-large-v3-turbo` | 100 | 2.3 [1.7, 3.0] | 5.3 [4.1, 6.6] | 0.030 | 1621 | 2.1 | <\|en\|> | yes |
| `omniasr-ctc-1b` | 100 | 4.0 [3.3, 4.8] | 13.0 [11.0, 14.9] | 0.007 | 2158 | 8.0 | model decides | yes |
| `omniasr-ctc-300m` | 100 | 7.4 [6.2, 8.7] | 20.7 [18.1, 23.2] | 0.004 | 917 | 2.2 | model decides | yes |

## 3. Proposed winner per language

Rule: lowest CER on the clean public clips among eligible models. The Opus column shows what
the same model scores on the codec the observer app sends.

| Language | Source | Proposed model | CER % [95% CI] | WER % [95% CI] | CER % on Opus copy | RTF | Peak VRAM, MB |
| --- | --- | --- | --- | --- | --- | ---: | ---: |
| Hausa | `fleurs` | `omniasr-ctc-1b` | 10.7 [8.1, 14.0] | 30.6 [27.1, 34.7] | 11.0 [8.3, 14.5] | 0.006 | 2085 |
| Yorùbá | `fleurs` | `omniasr-ctc-1b` | 17.8 [16.0, 19.9] | 54.3 [50.3, 58.8] | 18.3 [16.4, 20.6] | 0.006 | 2085 |
| Igbo | `fleurs` | `omniasr-llm-1b` | 14.1 [11.2, 17.8] | 35.1 [30.8, 40.0] | 12.9 [10.8, 15.5] | 0.115 | 4594 |
| Nigerian Pidgin | `pidgin1` | `whisper-pidgin-v1` | 9.6 [8.2, 11.2] | 21.7 [19.0, 24.5] | 9.7 [8.3, 11.3] | 0.037 | 1621 |
| English | `fleurs` | `whisper-large-v3` | 1.9 [1.3, 2.4] | 4.8 [3.6, 6.0] | 1.9 [1.4, 2.5] | 0.083 | 3231 |

This table applies the rule to every model measured. It is not the list of shipped models:
`docs/MODEL_CARD.md` holds that. `omniasr-llm-1b` (Omnilingual ASR LLM 1B v2) was measured on
22 Dec 2026 and is not shipped: it needs a GPU, and the hosted demo has none. The service keeps
`omniasr-ctc-1b` for Hausa, Yorùbá and Igbo, and `omniasr-ctc-300m` on a machine with no GPU.

## 4. Twenty worst transcripts per language

Not printed here. The run writes them to `eval/bakeoff/local/WORST_TRANSCRIPTS.md`, which git
ignores, for Bunmi and native-speaker reviewers. The native-speaker review: Not run. The team had
no participants and recruits none before submission. Reason for keeping it out: the sentences of the
Pidgin corpus are read news. They name real politicians and parties and repeat allegations
about named people. The project keeps such text out of its repo (`docs/RED_LINES.md`), so
the results files hold edit counts per clip and no sentence. The transcripts sit in the
cache folder beside the audio, and the one command rebuilds them.

## 5. Limits

Read the tables with these in mind.

- **Public clips decide.** The proposed winner and the bar use public clips only. The team's clips (source `testset`) are two or three per language, and no native speaker has checked their references. That review: Not run. The team had no participants and recruits none before submission. The clips show how far read speech overstates the models, and they are too few to rank two close models.
- **Read speech, not reports.** FLEURS holds people reading encyclopaedia sentences in a quiet place. The Pidgin corpus holds a small group of young speakers reading news sentences. An observer speaks freely, under stress, outdoors, about queues and ballot boxes. Expect higher error rates in use.
- **English is American English here.** No Nigerian-accented English test set passed the licence rule. The English rows show that a model handles English. They overstate what a Nigerian speaker will get.
- **Possible overlap between training and test data.** The two Pidgin fine-tunes trained on the training split of the same corpus the test clips come from: same domain, same kind of speaker. Their lead over the general models is real on this corpus and may shrink on other Pidgin speech. Whisper and Omnilingual ASR may have seen FLEURS. Treat each number as an upper bound.
- **One hundred clips per language.** The intervals show the sampling error. This test does not separate two models whose intervals overlap.
- **The Opus copy tests the codec alone.** It re-encodes a clean clip at the app's bitrate. It adds no phone microphone, no street noise and no distance from the mouth.
- **Yorùbá tone marks.** The stricter score counts a missing or wrong tone mark as an error. The second score removes tone marks from both sides first. The gap between the two is the share of errors that are tone marks alone. Only a native speaker can judge how much a toneless transcript loses. Not run. The team had no participants and recruits none before submission.
- **Word error rates run high for Hausa, Yorùbá and Igbo.** A word counts as wrong if one letter differs. Character error rate is the fairer measure for these languages, and the winner rule uses it.
- **Numbers and names.** The scorer does not map "5" to "five". The FLEURS sentences hold many figures and foreign names, and both show up among the worst Hausa transcripts. Observer reports hold fewer of each.
- **Whisper repeats itself.** On some Hausa, Yorùbá and Igbo clips, Whisper large-v3-turbo fell into a loop and wrote one word or letter hundreds of times. That is why its error rates pass 100% and its intervals are wide. The runs used plain greedy decoding with no repetition guard, the same for each Whisper model.
- **No language hint for Omnilingual ASR.** The CTC models take none. The smaller one wrote part of a Pidgin clip with Igbo letters, and the larger one wrote one Hausa clip in Arabic script.
- **Speed is single-clip speed on this laptop.** No batching. Load time is from the local cache and includes reading the weights from disk.
- **Hausa hooked letters.** The stricter Hausa score counts ƙ against k as an error. The second score folds hooked letters, diacritics and apostrophes on both sides. The gap between the two is the share of errors that are spelling marks alone. The stricter score stays the main one.
- **Models not run.** `CANDIDATES.md` lists each one and the reason: licence, size, or time.

## 6. Proposed bar for "good enough for voice"

Tofa and Bunmi set the bar. This is a proposal.

A transcript in this system is a draft for a coordinator who has the audio beside it. It then feeds translation and a category suggestion. The bar asks whether the draft helps more than it misleads.

Proposed, per language, for the proposed model:

1. Character error rate at or below 15% on the clean clips.
2. The upper end of its 95% interval at or below 20%.
3. The Opus copy costs no more than 3 points of character error rate.
4. For Yorùbá, apply 1 and 2 to the score without tone marks, and show the stricter score beside it.
5. The same three tests on the team's own clips, with at least ten per language. Not run. The team had no participants and recruits none before submission. The set stays at two or three clips per language, so each pass below stays provisional.

A language that fails keeps typed reports and leaves the voice claims, as the risk table in `docs/SPRINT_PLAN.md` says. The table below applies tests 1 to 4 to the numbers above. Test 5 was not run for any language.

| Language | Model | 1. CER at or below 15% | 2. Upper bound at or below 20% | 3. Opus cost at or below 3 points | Tests 1 to 3 |
| --- | --- | --- | --- | --- | --- |
| Hausa | `omniasr-ctc-1b` | 10.7: pass | 14.0: pass | +0.3: pass | provisional pass |
| Yorùbá, no tone marks | `omniasr-ctc-1b` | 9.3: pass | 10.4: pass | +0.3: pass | provisional pass |
| Igbo | `omniasr-llm-1b` | 14.1: pass | 17.8: pass | -1.1: pass | provisional pass |
| Nigerian Pidgin | `whisper-pidgin-v1` | 9.6: pass | 11.2: pass | +0.1: pass | provisional pass |
| English | `whisper-large-v3` | 1.9: pass | 2.4: pass | +0.0: pass | provisional pass |

## 7. Models and weight files

| Model | Hub id | Revision | Licence | Weight file | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `obum-whisper-medium-pcm` | `Mansa-Labs/obum-whisper-medium-nigerian-pidgin` | `a111adbc2488` | CC-BY-4.0 | `model.safetensors` | `4ddf6f1a950519c6f8c43b250e45395582bff5794b848e278f6abb191402a991` |
| `omniasr-ctc-1b` | `hf-audio/omniasr-ctc-1b-v2` | `9e5b822cfca5` | Apache-2.0 | `model.safetensors` | `0e01db42fe37ee6fc60b69652e0c92433ce94b79009a2bf98735f783f3bab897` |
| `omniasr-ctc-300m` | `hf-audio/omniasr-ctc-300m-v2` | `fb9c4942543c` | Apache-2.0 | `model.safetensors` | `e44d0377a3b259fe3bad3843b5a0e324f5131666f5c4b09e47d4df9bdd5cf358` |
| `omniasr-llm-1b` | `hf-audio/omniasr-llm-1b-v2` | `c1cfc34cf1a3` | Apache-2.0 | `model.safetensors` | `9dd460ffda471d7bd2752feab20931e7c0d92887a3db372005bb28fbbd14e02d` |
| `whisper-large-v3` | `openai/whisper-large-v3` | `06f233fe06e7` | Apache-2.0 | `model.safetensors` | `a8e94b85976e5864ba3e9525c7e6c83b2a1eca42d4b797a0c7c24d778e40fd95` |
| `whisper-large-v3-turbo` | `openai/whisper-large-v3-turbo` | `41f01f3fe87f` | MIT | `model.safetensors` | `542566a422ae4f3fd23f1ba11add198fca01bbf82e66e6a2857b3f608b1eb9d1` |
| `whisper-pidgin-v1` | `michaelodafe/whisper-pidgin-v1` | `a27e168161a2` | MIT | `adapter_model.safetensors` | `e29ed10d7cccf1578282606c3276064d42100aed539ee688355cb47d64ea4a14` |
| `whisper-pidgin-v1` | `openai/whisper-large-v3-turbo` | `41f01f3fe87f` | MIT | `model.safetensors` | `542566a422ae4f3fd23f1ba11add198fca01bbf82e66e6a2857b3f608b1eb9d1` |

## 8. Comparison for the choice per language

Tofa's decision of 24 Dec 2026: no switch. The service keeps the CTC models (section 3 says why).

Every model on Hausa, Yorùbá and Igbo, lowest CER on the clean public clips first. Second form:
marks folded for Hausa, no tone marks for Yorùbá. Time per clip is model time on FLEURS and on
the team's clips, which run longer. The team's clips are two or three per language: a smoke test.

The Omnilingual CTC rows cut the audio at pauses into pieces of 15 s or less, as the service does.
A row marked "30 s windows (30 Nov)" is the same model on the same public clips before that change.

| Language | Model | FLEURS clean, CER / WER % | Second form, CER / WER % | FLEURS Opus, CER / WER % | Team clips, CER / WER % (n) | s per clip, FLEURS / team | Peak VRAM, MB | Licence |
| --- | --- | --- | --- | --- | --- | --- | ---: | --- |
| Hausa | `omniasr-ctc-1b`, 30 s windows (30 Nov) | 7.1 / 25.4 | 6.4 / 22.6 | 7.1 / 26.2 | 17.9 / 52.7 (2) | 0.11 / 0.17 | 2274 | Apache-2.0 |
| Hausa | `omniasr-ctc-300m`, 30 s windows (30 Nov) | 9.4 / 34.0 | 8.7 / 31.5 | 9.7 / 34.7 | 24.9 / 74.0 (2) | 0.05 / 0.07 | 1033 | Apache-2.0 |
| Hausa | `omniasr-ctc-1b` | 10.7 / 30.6 | 9.9 / 27.3 | 11.0 / 30.8 | 17.9 / 52.7 (2) | 0.11 / 0.17 | 2085 | Apache-2.0 |
| Hausa | `omniasr-ctc-300m` | 11.8 / 37.4 | 11.0 / 34.9 | 12.2 / 38.8 | 24.9 / 74.0 (2) | 0.06 / 0.07 | 844 | Apache-2.0 |
| Hausa | `omniasr-llm-1b` | 17.3 / 34.0 | 16.4 / 30.2 | 15.4 / 31.2 | 11.7 / 29.0 (2) | 2.26 / 5.01 | 4594 | Apache-2.0 |
| Hausa | `whisper-large-v3` | 29.3 / 86.1 | 28.7 / 85.2 | 29.7 / 86.5 | 33.9 / 78.1 (2) | 1.22 / 2.62 | 3237 | Apache-2.0 |
| Hausa | `whisper-large-v3-turbo` | 107.6 / 152.5 | 105.6 / 152.1 | 63.2 / 121.3 | 154.7 / 194.7 (2) | 0.68 / 0.88 | 1624 | MIT |
| Yorùbá | `omniasr-ctc-1b` | 17.8 / 54.3 | 9.3 / 33.9 | 18.3 / 55.3 | 43.8 / 84.5 (3) | 0.09 / 0.22 | 2085 | Apache-2.0 |
| Yorùbá | `omniasr-ctc-1b`, 30 s windows (30 Nov) | 17.9 / 54.2 | 9.3 / 34.1 | 18.0 / 54.8 | 43.8 / 84.5 (3) | 0.09 / 0.22 | 2274 | Apache-2.0 |
| Yorùbá | `omniasr-llm-1b` | 20.5 / 51.9 | 10.0 / 29.7 | 19.6 / 51.7 | 30.8 / 63.4 (3) | 1.82 / 9.15 | 4594 | Apache-2.0 |
| Yorùbá | `omniasr-ctc-300m`, 30 s windows (30 Nov) | 20.5 / 60.9 | 11.4 / 41.1 | 20.7 / 60.7 | 45.2 / 90.2 (3) | 0.04 / 0.10 | 1033 | Apache-2.0 |
| Yorùbá | `omniasr-ctc-300m` | 20.7 / 61.0 | 11.5 / 41.0 | 20.9 / 60.8 | 45.2 / 90.2 (3) | 0.05 / 0.10 | 844 | Apache-2.0 |
| Yorùbá | `whisper-large-v3-turbo` | 47.6 / 105.2 | 33.3 / 91.1 | 62.5 / 110.5 | 150.8 / 227.2 (3) | 0.52 / 1.84 | 1624 | MIT |
| Yorùbá | `whisper-large-v3` | 49.3 / 99.9 | 34.0 / 89.0 | 49.6 / 99.5 | 73.3 / 111.9 (3) | 1.15 / 4.86 | 3300 | Apache-2.0 |
| Igbo | `omniasr-llm-1b` | 14.1 / 35.1 | none | 12.9 / 33.9 | 20.3 / 45.8 (2) | 2.05 / 4.71 | 4594 | Apache-2.0 |
| Igbo | `omniasr-ctc-1b`, 30 s windows (30 Nov) | 14.1 / 45.0 | none | 14.7 / 46.2 | 30.0 / 74.2 (2) | 0.11 / 0.14 | 2274 | Apache-2.0 |
| Igbo | `omniasr-ctc-1b` | 15.0 / 47.5 | none | 15.4 / 47.8 | 30.0 / 74.2 (2) | 0.10 / 0.14 | 2085 | Apache-2.0 |
| Igbo | `omniasr-ctc-300m`, 30 s windows (30 Nov) | 15.8 / 51.3 | none | 16.8 / 52.8 | 33.7 / 80.0 (2) | 0.05 / 0.05 | 1033 | Apache-2.0 |
| Igbo | `omniasr-ctc-300m` | 18.0 / 54.3 | none | 18.6 / 55.6 | 33.7 / 80.0 (2) | 0.06 / 0.05 | 844 | Apache-2.0 |
| Igbo | `whisper-large-v3` | 41.6 / 92.6 | none | 50.0 / 98.4 | 40.1 / 85.8 (2) | 1.53 / 2.13 | 3300 | Apache-2.0 |
| Igbo | `whisper-large-v3-turbo` | 77.3 / 127.7 | none | 98.8 / 168.4 | 85.5 / 97.4 (2) | 0.65 / 0.43 | 1624 | MIT |
