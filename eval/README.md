# eval

The bake-off and the evaluation harness. Each number in the submission traces to a file under this folder.

| Folder | Arrives in | Holds |
| --- | --- | --- |
| `bakeoff/` | Prompt 02 | Candidate list with licences, the runner, raw results, `RESULTS.md` |
| `translation/`, `triage/` | Prompt 03 | Small comparisons that pick the translation and triage models |
| `run_all.py`, `harness/`, `data/`, `results/`, `tests/` | Prompt 07 | The full harness, its synthetic sets, its output and its tests |
| `pipeline/run.py` | Prompt 03, repaired in 07 | Public clips through the API with a signed, enrolled device |
| `usability/sessions.csv`, `usability/review_timing.csv` | Bunmi's sheets, planned for 7 to 9 Dec. Not run. The team had no participants and recruits none before submission. | Time-to-file per participant code; coordinator time per report. The templates and the suites stay for a pilot. |

Rules:

- One command reproduces each table, with a fixed seed.
- Tables in `docs/` come from results files by script. Type no number by hand.
- `data/testset` trains nothing and tunes nothing. A leakage check enforces it.
- No audio and no model weight in git.
- Show `n` and a confidence interval beside each number. Report the weakest language too.
- Record the licence of each model and corpus before use.

## Run the harness

```
eval/.venv/Scripts/python eval/run_all.py                 # offline suites; rebuilds both front ends
eval/.venv/Scripts/python eval/run_all.py --live          # plus latency and the design audit
eval/.venv/Scripts/python -m pytest eval/tests            # the harness's own tests
```

Offline needs the Python environment (`eval/requirements.txt`, plus `cryptography` for the pipeline script), Node and `npm ci`. With the AI service running (`npm run dev:ai`), the test-set suites send voice and Hausa, Yorùbá and Igbo rows through it; without it, typed English and Pidgin rows run in process and the harness counts the rest as not processed.

`--live` also needs the database, the API (`npm run dev -w @plainsight/api`) and the AI service, a rehearsal database (the run creates the admin `eval-07` and enrols devices), the bake-off cache for the public clips, Chrome, and the browser tools, kept out of git:

```
npm install --prefix var/evaltools --save-exact playwright-core@1.65.2 axe-core@4.14.1 lighthouse@13.6.0
```

`axe-core` is MPL-2.0, so it stays in `var/` (gitignored) and never enters `package.json`.

Exit codes: 0 done; 1 the report check failed (a hand-typed or stale number); 2 the leakage check stopped the run; 3 a party swap changed an output (bring it to Tofa before touching the model).

## Suites

| Suite | Needs test data | Results file |
| --- | --- | --- |
| Leakage check | No (also checks the synthetic sets) | `leakage.json` |
| Speech, WER and CER | Yes | `speech.json` |
| Translation, chrF++ and adequacy | Yes (`data/testset/adequacy.csv` for ratings: none, final) | `translation.json` |
| Triage, against the organisers' baseline | Yes | `triage.json` |
| End to end | Yes | `end_to_end.json` |
| Neutrality, party swap | No (synthetic); test-set rows too when present | `neutrality.json` |
| Robustness, text | No (dev-set variants) | `robustness_text.json` |
| Name masking | No (synthetic) | `masking.json` |
| Human in the loop | Yes (`usability/review_timing.csv`) | `human_in_the_loop.json` |
| Usability | Yes (`usability/sessions.csv`) | `usability.json` |
| Bundle size | No | `bundle.json` |
| Robustness, audio (noise, low bitrate) | No (public clips), `--live`; test-set clips too when present | `robustness_audio.json` |
| Latency, upload to dashboard | No (public clips), `--live` | `performance.json`; `performance_cpu.json` when the AI service runs in CPU mode |
| Design audit, keyboard checks, Lighthouse and 3G first load | No, `--live` | `design_audit.json`, `design_bugs.md` |

`results/failures.md` lists the ten worst cases per suite. Each sheet has a template beside it (`*.template.csv`): copy it to the name above and delete the example row.

The harness keeps the previous result files in `results/history/<commit of the old run>/` if a re-run changes a table.

CPU-profile latency: stop the AI service, start it with `PLAINSIGHT_AI_MODE=cpu`, and run `--live` again; the run writes `performance_cpu.json` beside the GPU file.
