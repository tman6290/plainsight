# Task prompts for Claude Code

One prompt per milestone in `docs/SPRINT_PLAN.md`. Each prompt states a goal, the scope, the acceptance checks and the points where Claude Code must stop and ask.

## How to run one

1. Open this folder in Claude Code. `CLAUDE.md` loads by itself.
2. Start a fresh session for each prompt.
3. Type: `Read prompts/01-walking-skeleton.md and carry it out.`
4. Read the plan Claude Code proposes. Push back before it writes code.
5. When it reports done, run the acceptance checks yourself. Review the diff.
6. Fill in the sign-off line in `docs/AI_ASSISTANCE_LOG.md`, then merge the branch.

A prompt that grew stale gets edited before it runs. Prompts 05 to 09 carry a "Revise before running" note that lists what to check.

## Order

| # | Prompt | Dates | Done when |
| --- | --- | --- | --- |
| 01 | `01-walking-skeleton.md` | Sat 28 to Sun 29 Nov | A report filed on a phone shows on the dashboard |
| 02 | `02-speech-bakeoff.md` | Mon 30 Nov to Tue 1 Dec | A results table names a speech model per language |
| 03 | `03-ai-service.md` | Tue 1 to Wed 2 Dec | One clip per language runs end to end |
| 04 | `04-offline-invite-signing.md` | Thu 3 to Fri 4 Dec | Demo moment 1 passes on an Android phone |
| 05 | `05-audit-log-receipts.md` | Sat 5 Dec | Demo moment 2 passes |
| 06 | `06-coordinator-workflow.md` | Sat 5 to Sun 6 Dec | A coordinator works the queue end to end. Feature freeze. |
| 07 | `07-evaluation-harness.md` | Mon 7 to Wed 9 Dec | The evaluation report holds measured numbers per language |
| 08 | `08-docs-fresh-clone.md` | Thu 10 to Fri 11 Dec | A person outside the team runs the app from the README alone |
| 09 | `09-submission-dry-run.md` | Sat 12 Dec | Each submission item sits in the repo or the form draft |

## Design and security references

Each prompt has a "Design and security" section. It names the screens in `design/screens` to build from and the requirements in `docs/SECURITY.md` to meet. Open `design/screens/index.html` in a browser to see the screens.

## Ground rules for each session

- Claude Code works on a branch and does not push. Tofa merges.
- A check counts as passed after someone ran it and saw it pass.
- A task that touches `docs/RED_LINES.md` stops for a decision.
- Scope creep goes into a "Later" list at the bottom of the session's log entry.

## If a session goes wrong

- Tests fail and the fix keeps growing: stop, ask for a summary of the cause, and decide with a clear head.
- Claude Code proposes a new dependency or service: ask for the licence, the size and the alternative.
- The milestone slips a day: apply the cut order in `docs/SPRINT_PLAN.md` before adding hours.
