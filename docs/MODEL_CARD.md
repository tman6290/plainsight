# Model / System Card: Plain Sight

Organisers' template (`docs/05_templates/MODEL_CARD.md`, CC BY 4.0, Rise Networks), copied at commit `47ea94a`. Owner: Tofa. Final by Fri 11 Dec 2026. Status: template with notes. Fill the evaluation table from the harness output only.

## Summary
What it does, model type, version, date, authors.

## Intended use
Primary users, intended tasks. **Out-of-scope uses** (e.g. declaring results, persuasion, profiling individuals).

## Training and data
Datasets (link DATASHEET), size, languages, collection method, licences, known gaps. Synthetic vs real proportion.

## Evaluation
| Slice (language/region/group) | n | Precision | Recall | F1 | Notes |
|---|---|---|---|---|---|
Test set construction, leakage checks, confidence intervals, comparison to baseline.

## Error analysis
Top failure modes with examples; false positive and false negative consequences and who bears them.

## Fairness and bias
Languages/dialects/groups tested; disparities found; mitigations.

## Uncertainty and abstention
How confidence is calculated; threshold; what happens on low confidence.

## Human oversight
Who reviews outputs; override mechanism; audit log.

## Ethical and legal considerations
Nonpartisan design, data protection (NDPA 2023), electoral-law constraints, misuse risks and mitigations.

## Maintenance
Monitoring, retraining plan, contact for issues.

## Notes so far (28 Nov 2026)

- **System, not one model.** The card covers the full pipeline: speech to text, translation, category and severity suggestion, corroboration rule, name masking. List each model with its id, version and licence once the bake-off picks them.
- **Out-of-scope uses to state:** declaring or predicting results, ruling on fraud, identifying or profiling observers or voters, public reporting by citizens, persuasion of any kind.
- **Slices for the evaluation table:** Hausa, Yorùbá, Igbo, Pidgin, English; voice against typed; plain against paraphrased and code-switched.
- **Abstention:** confidence below the threshold sends a report to the manual queue with no suggested category.
- **Human oversight:** the coordinator decides on each report. The audit log records each decision.
- **Excluded models:** NLLB-200 (non-commercial licence). Record any other exclusion and its reason.
