## Reading these numbers

Run on 1 Dec 2026 on the development laptop (RTX 5070 Laptop GPU, 8 GB).

**Choice: the baseline (TF-IDF with logistic regression) is the triage model.** The open LLMs stay in the code behind the same interface, switched off.

Why:

- **It was right more often.** First choice right on 79% of the labelled dev reports, against 62% for Qwen2.5 1.5B and 18% for Qwen2.5 0.5B. The intervals for the baseline and the 1.5B model overlap, so this dev set does not prove the baseline better. It does show that a small LLM brings no gain here.
- **It cannot follow an instruction.** It counts words. All six injected reports kept their category and severity. Both LLMs did what an injected sentence asked in some cases, at confidence above the threshold (see the table above). The service's guard limits what an LLM can output, and it cannot stop the scores tilting.
- **It costs nothing to run.** No GPU memory, about 3 ms per report, and it trains at start-up in a few seconds. The 1.5B model took 3.3 GB of VRAM, which does not fit beside the speech models (about 5.5 GB of 8 GB).
- **Pidgin held up.** The baseline's first choice was right on 86% of the Pidgin dev reports with no translation step. So Pidgin passes through untranslated.

## Limits

- **The dev set is synthetic and small.** 68 reports, written for this project by the same author (Claude Code) as the baseline's training paraphrases. The two files share no sentence, and the style is still close. The team's own test set holds seven recorded clips, too few to confirm or correct these numbers (`docs/EVALUATION_REPORT.md`, section 4.3). No native speaker has reviewed the Pidgin lines. Not run. The team had no participants and recruits none before submission.
- **The baseline suggests rarely at the starting threshold.** At 0.6 it gave a suggestion on 20% of labelled reports and sent the rest to manual review. Every suggestion it did give was right. The threshold was never tuned on observer reports: seven clips are too few. The table above shows the trade.
- **The baseline's confidence is the classifier's probability, uncalibrated.** Treat it as a ranking signal, not a chance of being right.
- **Severity from the baseline is the category's typical severity** from `categories.json`. The organisers' starter data assigns severities almost at random within a category, so there is nothing to learn from. A coordinator sets the real severity.
- **A bag of words can be tilted by word choice.** A report stuffed with words from another category would move the scores. It cannot be told what to do.
- **Larger LLMs were not run.** A 7B model does not fit the card beside the speech models. Qwen2.5 3B has a research-only licence.
- **The LLMs were scored through one prompt design** (multiple choice, next-token scores). Another design might score higher. None was tried.
