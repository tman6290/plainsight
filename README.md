# Plain Sight

> Voice-first incident reporting for accredited election observers, with a human coordinator deciding on each report. **Track:** 5 | **Team:** Team Farinu | **Status:** Prototype in progress

Structure follows the organisers' `README_TEMPLATE.md`. Sections marked *pending* fill in as the sprint lands. "Plain Sight" is a working name.

## Problem

On election day, observers send incident reports from polling units in different languages, formats and levels of detail. Coordinators at observer groups decide under time pressure which reports are complete, which repeat the same incident and which need follow-up. Observers who prefer Hausa, Yorùbá, Igbo or Pidgin, or who have low literacy, struggle to file detailed written reports, and networks drop at many polling units.

Track 5 brief, problem statements 5A, 5B, 5C and 5E. Full statement: `docs/PROBLEM_STATEMENT.md`.

## What it does (and does not do)

- Does: take a spoken or typed report in Hausa, Yorùbá, Igbo, Pidgin or English, offline if needed.
- Does: transcribe, translate to English, and suggest a category and severity with a confidence score.
- Does: sign each report on the phone, log each event in a hash-chained audit log, and give the observer a receipt.
- Does: put each report in front of a human coordinator who confirms, corrects, merges or rejects it.
- Does NOT: declare results, rule on fraud, name wrongdoers or publish anything.
- Does NOT: store an observer's name, phone number, email, GPS position or IP address.
- Does NOT: take reports from the public. Accredited observers join by invite.
- Does NOT: touch INEC systems or real election data. Polling units are fictional.

## Demo

*Pending.* Video (3 minutes) and demo link arrive on Sat 12 Dec 2026.

## Quick start

*Pending prompt 01.* Today the repo holds the scaffold and the database service:

```bash
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
# set POSTGRES_PASSWORD in .env
docker compose up -d db
```

## Data

- Organisers' synthetic starter pack (`data/starter/`, CC BY 4.0, all fictional).
- The team's multilingual test set (`data/testset/`), recorded by consenting volunteers.
- Public speech corpora for the model comparison, listed in `eval/bakeoff/CANDIDATES.md` once the bake-off runs.

**No personal voter data and no live-system data.** See `docs/DATASHEET.md`.

## How it works

Observer PWA (React) to API (Node, Express, TypeScript) to PostgreSQL, with a Python model service on an internal network. Design: `docs/ARCHITECTURE.md`.

## Results

*Pending.* Measured per-language numbers arrive by Wed 9 Dec 2026 in `docs/EVALUATION_REPORT.md`.

| Metric | Value | Test set | Notes |
| --- | --- | --- | --- |

## Safety, privacy and limitations

`docs/SAFETY_AND_LIMITATIONS.md` and `docs/RED_LINES.md`. A coordinator reviews each report. This prototype is not approved for operational electoral deployment.

## Accessibility and languages

Hausa, Yorùbá, Igbo, Nigerian Pidgin, English. Target: WCAG 2.2 AA, a first load under 200 KB of JavaScript, full reporting with no network. Status: *pending measurement*.

## Team and contributions

| Name | Role |
| --- | --- |
| Tofarati Farinu | Team lead, Software/AI Engineer |
| Bunmi Farinu | Project Manager, data and evaluation |

## Licence and acknowledgements

Code: Apache-2.0 (`LICENSE`). Docs and the team's datasets: CC BY 4.0. Third-party material: `NOTICE`.

Built for the #AI4Elections Hackathon 2026, organised by Rise Networks. Participation by any institution implies no endorsement.

**AI-tool assistance.** The team builds with Claude and Claude Code and reviews each change. `docs/AI_ASSISTANCE_LOG.md` records which parts the tools wrote and how the team verified them.
