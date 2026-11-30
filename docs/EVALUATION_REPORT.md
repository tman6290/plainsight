# Evaluation Report: Plain Sight

Organisers' template (`docs/05_templates/EVALUATION_REPORT_TEMPLATE.md`, CC BY 4.0, Rise Networks), copied at commit `47ea94a`. Owner: Tofa (harness and numbers), Bunmi (test set, usability, failure cases). Numbers due Wed 9 Dec 2026. Status: template. Prompt 07 fills the tables from `eval/results/`. Type no number by hand.

1. **Objective and success criteria** (link to track brief).
2. **Test data:** source, size, how split, held-out guarantee, leakage checks.
3. **Baselines:** simple rule/model you beat (or did not).
4. **Results:** overall and per-slice table; confidence intervals; ablations.
5. **Human-in-the-loop impact:** reviewer time saved, alerts per 1,000 records, agreement with human labels.
6. **Robustness:** typos, code-switching, paraphrase, low bandwidth, adversarial examples.
7. **Usability/accessibility testing:** participants (consented), tasks, findings, WCAG audit.
8. **Failure cases** with examples and fixes attempted.
9. **Reproducibility:** command(s), seeds, environment, runtime.
10. **Conclusion and next steps** including what you would need to validate in a real setting.

## Notes so far (28 Nov 2026)

- **Baseline to beat:** the organisers' TF-IDF with logistic regression classifier. It scores near 100% on their starter data because each category uses one template sentence, so the comparison runs on our own test set.
- **Slices:** per language; voice against typed; plain, paraphrased, code-switched, noisy.
- **Neutrality:** party-swap test. Swap the fictional party name in a report and compare category, severity and confidence.
- **Human in the loop:** coordinator time per report with and without AI suggestions; agreement between suggestion and decision.
- **Usability:** time-to-file and completeness with 3 to 5 consented participants; WCAG audit.
