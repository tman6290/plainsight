# Prompt 09: Submission dry run

**When:** Sat 12 Dec 2026. **Branch:** `chore/09-submission`.
**Done when:** each submission item sits in the repo or the form draft, and a gap report says so item by item.

**Revise before running.** Re-read the organisers' general rules, onboarding guide and Slack for the final submission instructions, the deadline time and the form. Their word beats this file. Read `docs/ORGANISER_UPDATES.md` first: since 10 Dec the submission needs an Azure deployment URL alongside the repository URL, so add that URL to the items you audit.

## Goal

Audit the repo against the submission package and hand Tofa a gap report. Claude Code audits and prepares. Tofa and Bunmi record the video, flip the repo to public and submit.

## Design and security

- Security: `docs/SECURITY.md` S11.1 to S11.8 (protecting the team), checked line by line before the repo goes public.

## Step 1: audit against the package

The rules (general challenge rules, commit `47ea94a`) list nine items, and the code of conduct adds a tenth:

| # | Item | Requirement | Where it should be |
| --- | --- | --- | --- |
| 1 | Working prototype | Runs from the repo by following the README; demo link or reproducible setup | `README.md`, `docker-compose.yml` |
| 2 | Repository | Public, open licence | GitHub, `LICENSE`, `NOTICE` |
| 3 | Problem statement | Which brief, which user, which pain; one page at most | `docs/PROBLEM_STATEMENT.md` |
| 4 | Methodology | Approach, data used, evaluation method | `docs/METHODOLOGY.md` |
| 5 | Evidence | Metrics with test-set description, screenshots or recording, failure cases | `docs/EVALUATION_REPORT.md`, `eval/results` |
| 6 | Model/System Card | Organisers' template | `docs/MODEL_CARD.md` |
| 7 | Safety and Limitations | Organisers' template, signed statement | `docs/SAFETY_AND_LIMITATIONS.md` |
| 8 | Datasheet | One per dataset created or used | `docs/DATASHEET*.md` |
| 9 | Demo video | 3 minutes at most | Link in `README.md` |
| 10 | AI-assistance disclosure | Which parts, how verified | `README.md`, `docs/AI_ASSISTANCE_LOG.md` |

For each item write: present or missing, complete or partial, the file, and what remains. Check the one-page limit on the problem statement by rendering it. Check that the safety statement carries the sentence "This prototype is not approved for operational electoral deployment." with a name and a date.

## Step 2: red-line sweep

Walk `docs/RED_LINES.md` rule by rule against the code, the data and the documents. Search the repo for: real party names, real polling unit codes, personal names in test data, phone numbers, email addresses, coordinates, any INEC URL. Report each hit with file and line.

## Step 3: before the repo goes public

Prepare a checklist for Tofa and run the parts a tool can run:

1. Secrets scan over the full history passes.
2. No audio from a volunteer sits in the repo or its history without that volunteer's written agreement to publication. List each audio file found.
3. `.env`, key files, model weights and database dumps are absent from history.
4. `LICENSE` is Apache-2.0. `NOTICE` carries each attribution. Docs and data state CC BY 4.0.
5. Commit messages and file contents contain nothing the team would regret in public.
6. The README renders well on GitHub: links resolve, images load, the quick start reads top to bottom.

Tofa flips the visibility himself. Tag the submitted commit `v1.0.0-submission` after he confirms.

## Step 4: demo support

- Check `docs/DEMO_SCRIPT.md` against the app as built: each beat must match a screen that exists.
- Write a reset script that returns the demo database to its starting state in one command.
- Run both demo moments twice on the composed stack and time them.

## Step 5: form draft

If the organisers have published a submission form, draft each answer in `docs/submission-form-draft.md` from the documents, in English, within any stated length limits. Leave identity and payment fields for Tofa.

## Out of scope

Code changes beyond a blocking bug. Publishing, pushing or submitting anything.

## Acceptance checks

1. `docs/submission-gap-report.md` covers the ten items, each with a status.
2. The red-line sweep lists zero open hits, or Tofa has ruled on each one.
3. The pre-publication checklist shows a result per line.
4. The reset script works twice in a row.

## Stop and ask

Anything that needs a judgment call on what to publish.

## Finish

Final log entry. Remind Tofa: submit the Azure deployment URL and the repository URL on Sun 13 Dec (official deadline: Mon 14 Dec 2026, 12:00 noon, WAT assumed), confirm receipt with the organisers, and keep the laptop setup and the Azure deployment untouched until the Grand Finale on Sat 19 Dec ends.
