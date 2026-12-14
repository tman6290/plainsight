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

## Draft text for each section

**DRAFT FOR BUNMI, 2 Dec 2026.** Claude Code prepared this section from facts already in the repo, so that the document's sections have material to start from. Nothing above it was changed. It needs Bunmi's judgement, wording and sign-off before any of it counts as the team's statement. Delete this note, and the words "draft", once she has made the text her own.

It holds no number: each figure lives in the file named beside the claim.

### 1. Approach (draft)

Plain Sight treats a report as evidence that must survive three weak points: a weak network, a language gap and doubt about whether anyone changed it. The report path has seven steps (`ARCHITECTURE.md`, section 3). The phone captures voice or text, queues it offline, and signs it with a key that never leaves the device. The server verifies the signature, stores the report, writes an entry in a hash-chained log and returns a signed receipt. A model service on the same machine transcribes, translates and suggests a category and severity. Rules link reports from the same polling unit and rank the queue. A coordinator then confirms, corrects, merges or rejects each report, and each decision is logged.

Two principles shaped each choice. First, the AI prepares and a person decides: each AI output is a labelled suggestion beside the original, and a low-confidence output is withheld. Second, verifiable by design: the system trusts no single actor, the team included, so anyone holding a receipt can check it against the log without trusting the server's answer.

The team built in thin vertical slices, one task prompt per milestone (`prompts/`), with tests written beside each feature and a security requirement list (`SECURITY.md`) that each prompt had to meet with a named proof.

### 2. Data (draft: replaces the table above once checked)

| Dataset | Source | Licence | Use |
| --- | --- | --- | --- |
| Synthetic polling units, incident reports, logistics | Organisers' starter pack | CC BY 4.0 | Polling unit list, triage training text, demo data |
| Synthetic paraphrases and dev set | Written for this project | With the repo | Triage training and tuning |
| Synthetic harness sets (party swap, name masking, paraphrases) | Written for this project | With the repo | Neutrality, masking and robustness tests |
| FLEURS; Nigerian Pidgin ASR corpus 1.0 | Public corpora | CC BY 4.0 | Scoring speech models only; nothing copied into the repo |
| Our multilingual test set | Team Farinu, consenting volunteers | To decide | Held-out evaluation only. Seven recorded clips on 14 Dec 2026; recordings and reference text unpublished. |

No voter data, no real election data, no data from any live system.

### 3. Model selection (draft)

- **Speech.** A bake-off on public test clips compared open models that fit an 8 GB GPU and whose weights and training data carry a licence that allows commercial use. The winner per language was the lowest character error rate. Several stronger-looking models were left out because their licence chain could not be verified. Source: `eval/bakeoff/RESULTS.md`, `eval/bakeoff/CANDIDATES.md`.
- **Translation.** Open models compared on public sentences, as clean text and as speech transcripts. Source: `eval/translation/RESULTS.md`.
- **Triage.** The organisers' baseline design against two small open language models on a synthetic dev set. The baseline was right more often, could not follow injected instructions and needs no GPU memory, so it shipped. Source: `eval/triage/RESULTS.md`.
- **Name masking, ranking, corroboration.** Rules in code, with no model, so a reader can check them.

### 4. Evaluation method (draft additions to the list above)

- One command (`eval/run_all.py`) runs each suite with a fixed seed and writes a results file; the report's tables are generated from those files, and the run fails if a number in the report was typed by hand.
- A leakage check runs first and stops the run if test text or audio matches training, tuning or prompt-example data.
- Rates carry 95% intervals. Small samples give wide intervals, and the report shows them.
- Measured so far, on synthetic or public data: party swap, injected instructions, text robustness, audio robustness, name masking, latency, bundle size, a design and accessibility audit. Measured on the team's test set on 14 Dec 2026, as a smoke test only (seven recorded clips, two or three per language, in Hausa, Yorùbá and Igbo, with references that no native speaker has checked): speech, translation, triage and end-to-end accuracy. Yorùbá is the weakest language for speech. Waiting for data: human-in-the-loop impact, usability.

### 5. What we did not test (draft)

- No real election and no accredited observer in the field.
- No measurement on clips recorded through the app, and only seven of the team's own recordings (voice notes).
- No Nigerian-accented English, spontaneous speech, accent, gender or age comparison.
- No native-speaker review of transcripts, translations or the Pidgin synthetic lines.
- No coordinator working a real queue under time pressure.
- No independent security review, and no load test.
- The offline flow, receipts and review desk ran in desktop browsers; the phone checks are still to do.
