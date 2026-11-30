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
