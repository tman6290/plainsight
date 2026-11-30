# Methodology

Owners: Tofa and Bunmi. Final by Fri 11 Dec 2026. The rules ask for approach, data used and evaluation method.

Status: outline. Fill each section from work done. Leave no number in this file that the evaluation harness did not produce.

## 1. Approach

- The seven-step report path (see `ARCHITECTURE.md`, section 3).
- The AI prepares evidence and a human decides.
- Verifiable by design: signatures, a hash-chained audit log, receipts, published checkpoints.

## 2. Data

| Dataset | Source | Licence | Use |
| --- | --- | --- | --- |
| Synthetic polling units, incidents, logistics | Organisers' starter pack | CC BY 4.0 | Polling unit list, baseline classifier, seed data |
| Our multilingual test set | Team Farinu, consenting volunteers | To decide | Held-out evaluation only |
| Public speech corpora | To record after the bake-off | Per corpus | Speech model comparison |

One datasheet per dataset we create or use: `DATASHEET.md`.

## 3. Model selection

The bake-off: candidates, clips, metrics, the winner per language and the reason. Source: `eval/bakeoff/RESULTS.md`.

## 4. Evaluation method

- Speech: word error rate and character error rate per language, with confidence intervals.
- Translation: an automatic score plus ratings from native speakers.
- Triage: category accuracy and severity error against human labels, per language, against the organisers' baseline.
- Neutrality: the party-swap test.
- Robustness: typos, code-switching, paraphrase, background noise, prompt-injection strings.
- Human in the loop: coordinator time per report, agreement between AI suggestions and coordinator decisions.
- Usability: time-to-file and report completeness with 3 to 5 consented participants. A WCAG audit of both front ends.

## 5. What we did not test

State each gap: no real election, no accredited observers in the field, a small volunteer sample.
