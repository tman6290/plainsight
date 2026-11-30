# data

## `starter/`: the organisers' synthetic data

Unchanged copies from the organisers' repo (`data/synthetic/`, commit `47ea94a`, 21 Nov 2026), CC BY 4.0, Rise Networks. **All of it is fictional.** Polling unit ids (`SIM-#####`), LGAs, wards and incidents refer to no real place, person or event. States and zones are real geography used for realism only. Read-only: change nothing here.

| File | Rows | Use in this project | SHA-256 |
| --- | --- | --- | --- |
| `polling_units_synthetic.csv` | 900 | The polling unit list in the observer app | `048f894f7fcb7b5adf96683b15dc96d83a64748e557426494951cec9de199195` |
| `incident_reports_synthetic.csv` | 400 | Baseline classifier, seed data | `d2baf87302781853c5646dfbafcdcf9a3f580bb034d6dd0c04366b7a9dd0c878` |
| `logistics_deliveries_synthetic.csv` | 300 | Spare. No current use. | `85bc694ac294d3bedc1e0ae424b306f435b2ffa67cc041030abc86481ca36370` |
| `DATA_DICTIONARY.md` | | The organisers' field descriptions | |

Two facts about the incident file shape the evaluation:

- Each category uses one template sentence, so a simple classifier scores near 100% on it. Accuracy claims need our own test set.
- The text is English only.

The files use CRLF line endings. `.gitattributes` keeps them byte for byte.

## `testset/`: our multilingual test set

Bunmi owns it. See `testset/README.md`. Held out: it trains nothing.

## Rules for any data in this repo

- Synthetic, public or expressly authorised. No voter register, no biometrics, no personal voter record, no scraped personal data.
- Fictional parties, fictional polling units, no real person's name.
- A voice recording is personal data. No audio in git without the speaker's written agreement to publication.
- Each dataset we create or use gets a datasheet (`docs/DATASHEET.md`).
