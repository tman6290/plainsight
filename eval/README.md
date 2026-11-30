# eval

The bake-off and the evaluation harness. Each number in the submission traces to a file under this folder.

| Folder | Arrives in | Holds |
| --- | --- | --- |
| `bakeoff/` | Prompt 02 | Candidate list with licences, the runner, raw results, `RESULTS.md` |
| `translation/`, `triage/` | Prompt 03 | Small comparisons that pick the translation and triage models |
| `run_all.py`, `results/` | Prompt 07 | The full harness and its output |
| `usability/sessions.csv` | Bunmi, 7 to 9 Dec | Time-to-file and completeness per participant code |

Rules:

- One command reproduces each table, with a fixed seed.
- Tables in `docs/` come from results files by script. Type no number by hand.
- `data/testset` trains nothing and tunes nothing. A leakage check enforces it.
- No audio and no model weight in git.
- Show `n` and a confidence interval beside each number. Report the weakest language too.
- Record the licence of each model and corpus before use.
