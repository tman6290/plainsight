# eval/bakeoff

The speech bake-off from `prompts/02-speech-bakeoff.md`: which open speech-to-text model serves each of Hausa, Yorùbá, Igbo, Nigerian Pidgin and English on the team's laptop.

| File | Holds |
| --- | --- |
| `CANDIDATES.md` | Each model and test corpus, its licence, its source, and whether it stays in |
| `run.py` | The one command: fetch clips, score models, build the report |
| `corpora.py` | Pinned test splits, the seeded sample, the Opus copy |
| `normalise.py`, `metrics.py` | Text normalisation, WER, CER, bootstrap intervals |
| `report.py` | Builds `RESULTS.md` from `results/*.json` |
| `notes.md` | The hand-written limits and the proposed bar, included in `RESULTS.md` |
| `manifests/*.jsonl` | The sampled clips: id, place in the corpus, SHA-256 of the audio. No sentence text. |
| `results/*.json` | Per model, language and variant: edit counts and timings per clip, model revision, weight hashes. No sentence text. |
| `local/` | The worst-transcript list for reviewers. Git ignores it: it quotes corpus sentences. |
| `RESULTS.md` | The table and the proposed winners. Built by script. |
| `tests/` | Unit tests for the normalisation and metric rules |

The model adapters live in `services/ai/plainsight_ai/asr`, so the AI service reuses them.

## Run it

From the repo root, in PowerShell or bash. Needs Python 3.15, `ffmpeg` on the PATH and an NVIDIA GPU with a current driver.

```
py -3.15 -m venv eval/.venv
eval/.venv/Scripts/python -m pip install torch==2.14.1 --index-url https://download.pytorch.org/whl/cu130
eval/.venv/Scripts/python -m pip install -r eval/requirements.txt
eval/.venv/Scripts/python eval/bakeoff/run.py
```

On Linux or macOS the interpreter sits at `eval/.venv/bin/python`.

- The first run downloads the test splits and the models into the Hugging Face cache, outside the repo. `CANDIDATES.md` gives the sizes.
- Extracted clips, their reference sentences and each model's transcripts go to `~/.cache/plainsight-bakeoff`. Set `PLAINSIGHT_BAKEOFF_CACHE` to move them.
- `--rescore` rebuilds `results/*.json` from the cached transcripts after a change to `normalise.py`.
- A second run skips finished work. `--force` redoes it. `--report-only` rebuilds `RESULTS.md` from the stored results.
- `--limit 3 --models whisper-large-v3-turbo` is a smoke test. It writes to `smoke/` and leaves the evidence alone.

## Tests

```
eval/.venv/Scripts/python -m pytest eval/bakeoff/tests services/ai/tests
```

## Rules

- No audio and no model weight enters git. `.gitignore` blocks both.
- No sentence from a public corpus enters git. The Pidgin corpus is read news that names real politicians and parties.
- A model enters `registry.py` only with a full commit hash and a row in `CANDIDATES.md`.
- No number in `RESULTS.md` is typed by hand.
