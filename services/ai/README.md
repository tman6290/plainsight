# services/ai

The model service: speech to text, translation to English, category and severity suggestion.

| Arrives in | What |
| --- | --- |
| Prompt 02 | Speech model adapters behind one interface (built for the bake-off) |
| Prompt 03 | The FastAPI service, translation and triage stages, guardrails |
| Prompt 06 | Name masking |

Rules for this service:

- Internal network only. Docker Compose publishes no host port for it.
- Report text is untrusted data. Keep it apart from instructions in any prompt.
- A category outside `packages/shared/data/categories.json` becomes an abstention.
- Each output carries a model id, a model version and a confidence score.
- No report text in logs.
- Open models with permissive licences. A hosted model needs Tofa's say and a line in the safety statement.

Stack: Python, FastAPI. Dev port 8000.

## Run it

```
npm run dev:ai                                  # from the repo root; binds 127.0.0.1:8000
eval/.venv/Scripts/python -m pytest services/ai/tests
```

`plainsight_ai/service.py` names the models each mode loads and the environment variables that switch them. `docs/API_REFERENCE.md` describes the endpoint. Comparisons that chose the models: `eval/bakeoff`, `eval/translation`, `eval/triage`.

| Mode | Speech | Translation | Triage |
| --- | --- | --- | --- |
| `gpu` (8 GB card) | Omnilingual ASR CTC 1B (ha, yo, ig), whisper-pidgin-v1 (pcm), Whisper large-v3-turbo (en) | MADLAD-400 3B, 4-bit (ha, yo, ig) | TF-IDF with logistic regression |
| `cpu` | Omnilingual ASR CTC 300M (ha, yo, ig), Whisper large-v3-turbo (pcm, en) | M2M100 418M | The same |

CPU mode exists so a machine with no GPU runs the whole pipeline. It is slower and less accurate, and has not been timed yet.
