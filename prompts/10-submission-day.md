# Prompt 10: Submission day

**When:** Mon 14 Dec 2026, before 12:00 noon WAT. **Branch:** `chore/10-submission-day`, cut from `feat/stt-providers`.
**Done when:** a release branch with a clean history is ready for Tofa to push, the checks pass, the evaluation tables hold numbers, and `docs/submission-form-draft.md` holds each answer.

This prompt replaces the parts of prompt 09 that never ran. Read `CLAUDE.md` ("Where things stand") and `docs/ORGANISER_UPDATES.md` first. The clock matters: do the steps in order, and report after each one. If a step stalls for more than 20 minutes, say so and move on.

## Goal

Get the repository ready to publish and submit. Claude Code prepares. Tofa pushes, flips the visibility, records the video and submits.

## Step 1: commit what sits in the working tree

`git status` shows document edits made by the Claude app on 10 and 14 Dec, plus new files (`docs/ORGANISER_UPDATES.md`, `docs/demo/trial-scenarios.md`, `prompts/10-submission-day.md`, `prompts/11-azure-deploy.md`). Read the diff. Commit it in small commits with imperative messages. Change no wording.

## Step 2: run the checks and paste each result

```
npm ci
npm test
npm run lint
npm run typecheck
npm run build
npm run licence:audit
npm run docs:check
```

Fix a failing test only when the fault is a blocking bug. Report anything else and leave it.

## Step 3: score the test set

Seven rows sit in `data/testset/manifest.csv`. With the database, the API and the model service running:

```
eval/.venv/Scripts/python eval/run_all.py --live
```

- The tables in `docs/EVALUATION_REPORT.md`, `docs/MODEL_CARD.md` and `docs/METHODOLOGY.md` must stop saying "waiting for the test set".
- State the sample size beside each number: two or three clips per language is a smoke test, and the documents must say so in plain words. Name the weakest language.
- State that no native speaker has checked the references, if that still holds.
- If the run fails and the fix is not quick, write the limit into the three documents instead: "The team's test set was not scored before submission."

## Step 4: a release branch with a clean history

Two things in the history must not go public: the public-corpus sentences in commit `5afc996` (they name real politicians and parties) and the text of clip `ig-002` (it refers to a real official). Rewriting the existing branches is against the working rules. Proposal, which needs Tofa's go-ahead before you run it:

```
git switch -c release/submission origin/main
git restore --source=chore/10-submission-day --worktree --staged -- .
git commit -m "Add the Plain Sight prototype as submitted"
```

That gives one commit on top of `origin/main`, with the final tree and none of the old history. No force push is needed. The cost: the public repository shows no commit-by-commit history. `docs/AI_ASSISTANCE_LOG.md` carries the record of the work instead; add one line to the README that says so. The old branches stay on Tofa's laptop.

Then, on `release/submission`:

1. Secrets scan over that branch's history with gitleaks and `.gitleaks.toml`.
2. List every audio file in the tree. There must be none: each test-set clip has `consent_public = no`.
3. Search the tree for real party names, real polling unit codes, phone numbers, email addresses, coordinates and any INEC address (the sweep of prompt 09, step 2). Report each hit with file and line.
4. Confirm that `.env`, `var/`, model weights and database dumps are absent.
5. Check each relative link and image path in `README.md`.

## Step 5: README and documents

- `README.md`, Demo section: replace the two stale lines. Video: a placeholder Tofa fills with the link. Hosted demo: the true state on the day, taken from `docs/ORGANISER_UPDATES.md` (no Azure invitation received, Docker setup as the fallback), or the URL if prompt 11 has run.
- Remove the "DRAFT FOR BUNMI" markers only where Bunmi or Tofa tells you the text is signed off. Do not sign for a person.
- `docs/SAFETY_AND_LIMITATIONS.md`: the statement needs a name and a date. Ask Tofa for both.

## Step 6: submission form draft

Write `docs/submission-form-draft.md`: team name, track, repository URL, deployment URL (or the fallback sentence), a 100-word summary, the list of documents with paths, the video link placeholder, and the AI-assistance disclosure in three sentences. Include this fallback sentence for use if no Azure access arrives: "The organisers' Azure invitation had not reached the team by the deadline. The repository's Docker setup runs the whole prototype with one command (README, quick start A), and the team will deploy to the hackathon's Azure as soon as access arrives."

## Out of scope

Pushing, publishing, changing the repository's visibility, submitting, creating a cloud resource. New features. Any change to the signed payload, the receipt or the audit log.

## Acceptance checks

1. Each command of step 2 ran, with its result pasted.
2. `npm run docs:check` output pasted, with each open line assigned to a person.
3. `release/submission` exists only after Tofa's go-ahead, and the five checks of step 4 show a result each.
4. `docs/submission-form-draft.md` exists.

## Stop and ask

Any judgment call on what to publish. Any hit in step 4. Any check that needs a person's signature.

## Finish

Entry in `docs/AI_ASSISTANCE_LOG.md`. Then give Tofa the hand-over list: push `release/submission` to `main`, set the repository to public, tag `v1.0.0-submission`, submit, confirm receipt with the organisers.
