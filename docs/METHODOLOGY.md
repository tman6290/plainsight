# Methodology

Owners: Tofa and Bunmi. The rules ask for approach, data used and evaluation method. This file holds no measured number: each figure lives in the file named beside the claim, produced by the evaluation harness.

## 1. Approach

Plain Sight treats a report as evidence that must survive three weak points: a weak network, a language gap and doubt about whether anyone changed it. The report path has seven steps (`ARCHITECTURE.md`, section 3). The phone captures voice or text, queues it offline, and signs it with a key that never leaves the device. The server verifies the signature, stores the report, writes an entry in a hash-chained log and returns a signed receipt. A model service on the same machine transcribes, translates and suggests a category and severity. Rules link reports from the same polling unit and rank the queue. A coordinator then confirms, corrects, merges or rejects each report, and the API logs each decision.

Two principles shaped each choice. First, the AI prepares and a person decides: each AI output is a labelled suggestion beside the original, and the system withholds a low-confidence output. Second, verifiable by design: the system trusts no single actor, the team included, so anyone holding a receipt can check it against the log without trusting the server's answer.

The team built in thin vertical slices, one task prompt per milestone (`prompts/`), with tests written beside each feature and a security requirement list (`SECURITY.md`) that each prompt had to meet with a named proof.

## 2. Data

| Dataset | Source | Licence | Use |
| --- | --- | --- | --- |
| Synthetic polling units, incident reports, logistics | Organisers' starter pack | CC BY 4.0 | Polling unit list, triage training text, demo data |
| Synthetic paraphrases and dev set | Written for this project | With the repo | Triage training and tuning |
| Synthetic harness sets (party swap, name masking, paraphrases) | Written for this project | With the repo | Neutrality, masking and robustness tests |
| FLEURS; Nigerian Pidgin ASR corpus 1.0 | Public corpora | CC BY 4.0 | Scoring speech models only; nothing copied into the repo |
| Our multilingual test set | Team Farinu, volunteers | Unpublished: each speaker agreed verbally, to evaluation by the team only; no written record | Held-out evaluation only. Seven recorded clips, final for the submission; recordings and reference text stay off the repo. |

No voter data, no real election data, no data from any live system. `DATASHEET.md` answers the datasheet questions for each dataset.

## 3. Model selection

- **Speech.** A bake-off on public test clips compared open models that fit an 8 GB GPU and whose weights and training data carry a licence that allows commercial use. The winner per language was the lowest character error rate. A larger model scored on 22 Dec 2026, Omnilingual ASR LLM 1B v2, did better on the team's clips and on public Igbo; it is not shipped, because it needs a GPU and the hosted demo has none. The team left out several stronger-looking models because it could not verify their licence chain. Source: `eval/bakeoff/RESULTS.md`, `eval/bakeoff/CANDIDATES.md`.
- **Translation.** Open models compared on public sentences, as clean text and as speech transcripts. Source: `eval/translation/RESULTS.md`.
- **Triage.** The organisers' baseline design against two small open language models on a synthetic dev set. The baseline was right more often, could not follow injected instructions and needs no GPU memory, so it shipped. Source: `eval/triage/RESULTS.md`.
- **Name masking, ranking, corroboration.** Rules in code, with no model, so a reader can check them.

## 4. Evaluation method

- One command (`eval/run_all.py`) runs each suite with a fixed seed and writes a results file. The run generates the report's tables from those files, and it fails if someone typed a number in the report by hand.
- A leakage check runs first and stops the run if test text or audio matches training, tuning or prompt-example data.
- Rates carry 95% intervals. Small samples give wide intervals, and the report shows them.
- Speech: word error rate and character error rate per language. Translation: an automatic score (chrF). Triage: category accuracy and severity error against labels, per language, against the organisers' baseline.
- Neutrality: the party-swap test. Robustness: typos, code-switching, paraphrase, background noise and prompt-injection strings. Name masking: invented name pairs.
- Latency, observer-app bundle size, and a design and accessibility audit of both front ends (WCAG 2.2 AA rules through axe-core).
- Measured on the team's test set on 14 Dec 2026, as a smoke test only (seven recorded clips, two or three per language, in Hausa, Yorùbá and Igbo, with references that no native speaker has checked): speech, translation, triage and end-to-end accuracy. Yorùbá is the weakest language for speech. Results: `EVALUATION_REPORT.md`.
- Native-speaker ratings of translations, coordinator time per report, agreement between AI suggestions and coordinator decisions, and time-to-file with 3 to 5 consented participants: Not run. The team had no participants and recruits none before submission.

## 5. What we did not test

- No real election and no accredited observer in the field.
- No measurement on clips recorded through the app, and only seven of the team's own recordings (voice notes).
- No Nigerian-accented English, and no comparison by accent, gender or age. Spontaneous speech on seven clips only.
- Native-speaker review of transcripts, translations, language labels, the Pidgin synthetic lines and the invented names in the masking set, a second labeller, and more clips: Not run. The team had no participants and recruits none before submission. `SAFETY_AND_LIMITATIONS.md`, section 5, lists each as what a pilot would need.
- No coordinator working a real queue under time pressure.
- No independent security review, and no load test.
- The offline flow, receipts and review desk were checked in desktop browsers and in a phone-sized browser window; the repo records no run on a real handset.
