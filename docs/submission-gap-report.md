# Submission gap report

Superseded: a record of 2 Dec 2026. Every item below was closed or restated by 18 Dec; `docs/submission-form-draft.md` holds the current state. Two items below asked for people: a native speaker's check of the invented names in the masking test data, and a person outside the team running the setup. Both, final on 24 Dec 2026: Not run. The team had no participants and recruits none before submission. The deadline is now Fri 8 Jan 2027.

Prompt 09, steps 1 to 3, run early on 2 Dec 2026 by Claude Code. The plan puts the prompt on Sat 12 Dec. Run it again on that day: this file says what was true eleven days before the deadline.

Update, 10 Dec 2026 (from Tofa, through the Claude app): this report predates two Slack posts. The post of 9 Dec confirms the deadline as Mon 14 Dec 2026, 12:00 noon. The submission now needs an Azure deployment URL alongside the repository URL, which this report does not cover. `docs/ORGANISER_UPDATES.md` has the detail.

Sources checked today: the organisers' public repository, which still sits at commit `47ea94a` (21 Nov 2026), the copy the team took. No new commit, so no new written rule. **Slack was not checked**: a tool cannot read it. The organisers' word there beats this file.

Not done here, on purpose: the demo reset script (it deletes data, so it waits for Tofa's go-ahead and his demo setup), the timed demo runs on a phone, the submission form draft (no form is published in the repository), the tag, and anything that publishes, pushes or submits.

## 1. The package, item by item

The organisers' rules list nine items. The code of conduct adds the tenth.

| # | Item | Status | Where | What remains |
| --- | --- | --- | --- | --- |
| 1 | Working prototype | Present, complete for a laptop | `README.md`, `docker-compose.yml`, `docs/fresh-clone-test.md` | A person outside the team has not run it. No demo link: the Docker setup stands in, which the rule allows ("demo link or reproducible setup"). The GPU image: see the note under this table. |
| 2 | Repository | Present, not public | `LICENSE` (Apache-2.0), `NOTICE` | The fork rule is settled (section 2): own repository, by the organisers' Slack statement of 27 Nov. Flip to public on 12 Dec after the checklist in section 4. Squash the prompt 02 branch first. |
| 3 | Problem statement | Present, partial | `docs/PROBLEM_STATEMENT.md` | Still an outline (Bunmi). It needs final prose and a source for each claim about election-day practice. At 1,879 characters it is well inside one page; check again once written. |
| 4 | Methodology | Present, partial | `docs/METHODOLOGY.md` | Outline, plus a draft section marked for Bunmi. |
| 5 | Evidence | Present, partial | `docs/EVALUATION_REPORT.md`, `eval/results`, `docs/screenshots` | Metrics exist for the suites that need no test data. Every per-language accuracy table waits for the team's test set. Failure cases: generated for the measured suites; Bunmi picks the ones to show. Screenshots: eight, synthetic data. |
| 6 | Model/System Card | Present, complete as far as measured | `docs/MODEL_CARD.md` | Each template section is filled. Two rows of the evaluation table wait for the test set. Tofa has not confirmed the model choices. |
| 7 | Safety and Limitations | Present, partial | `docs/SAFETY_AND_LIMITATIONS.md` | The template's sections are empty above Bunmi's notes; a draft for each sits below them. The four compliance boxes are unticked. The sentence "This prototype is not approved for operational electoral deployment." is there as the template's line, with the placeholder for a name and a date still in place: it needs a signature. |
| 8 | Datasheet | Present, partial | `docs/DATASHEET.md` | One file with notes and draft answers for the starter pack, the public corpora and the synthetic sets. The rule asks for one datasheet per dataset created or used: split or keep as one, Bunmi's call. The test set's own datasheet cannot be written until the set exists. |
| 9 | Demo video | Missing | Link to go in `README.md` | Record on Sat 12 Dec, 3 minutes at most. The demo script is an outline with draft notes. |
| 10 | AI-assistance disclosure | Present, complete, unsigned | `README.md`, `docs/AI_ASSISTANCE_LOG.md` | Every entry reads "Sign-off: PENDING", and the README says so. Tofa reviews, signs, then rewrites the README's last paragraph. |

`npm run docs:check` prints the same picture file by file, with line numbers.

Each of our documents carries each section heading of the organisers' template it follows (README, architecture, Model Card, safety statement, datasheet, evaluation report, API reference): compared by script against `docs/05_templates` of their repository today.

## 2. The fork rule: settled by Tofa on 2 Dec 2026

The organisers' written rule for the repository item reads: "Public repo forked from the hackathon template, open licence chosen by team." The team's repository is its own, not a fork.

**Tofa's ruling, 2 Dec 2026:** the fork part of that line is void. The organisers confirmed in Slack, in the channel `#help-and-support`, on 27 Nov 2026, that teams need not fork the hackathon repository. The team builds and submits from its own repository. The rest of the line stands: a public repository with an open licence (Apache-2.0).

Item 2 no longer counts as open on this point. It still needs the checks of section 4, the squash of the prompt 02 branch, and the flip to public.

Two notes, neither of which reopens the ruling:

- The statement lives in Slack, and the organisers' repository still carries the old wording (unchanged since 21 Nov). A tool cannot read Slack, so nothing in this repository proves the statement. A dated screenshot of the message, kept outside the repository, would let the team answer a judge who reads only the written rule.
- **A date to confirm.** Tofa's note gives the time limit for the public repository as "before Mon 14 Dec 2026, 12:00 noon WAT". The organisers' written rules say the package is "due 13th December 2026" with no time, and the team's plan is to submit on Sun 13 Dec before noon WAT. Nothing here changes the plan: submitting on the 13th meets either date. If the organisers have moved the deadline to the 14th, the sprint plan can gain a day of margin, and Tofa should say so.

## 3. Red-line sweep

Each rule of `docs/RED_LINES.md`, against the tracked files on the branch `fix/08-followups`. Searches ran with `git grep`; the searches left out the lockfile and the generated licence list.

| Rule | Search or check | Hits | Finding |
| --- | --- | --- | --- |
| Nonpartisan | Names and initials of Nigeria's registered parties | 0 | Test data uses "Party A" to "Party E". |
| No live systems | Any INEC web address, portal or results-viewer name | 0 | The word INEC appears in prose and in the masking code's acronym list only. The code contacts the model hub and the package indexes, nothing electoral. |
| Synthetic, public or authorised data | Each dataset in `docs/THIRD_PARTY_LICENCES.md` | n/a | Starter pack (synthetic), two public corpora (scoring only, nothing copied in), sets written for the project. The team's test set is not in the repository. |
| No reporter identity | Phone numbers (`+234`, eleven-digit mobile numbers) | 0 | |
| | Email addresses | 0 | Apart from the tools' no-reply address in commit trailers, outside the tree. |
| | Coordinates | 2 | Both are tests that send a latitude and longitude and assert the API refuses them (`apps/api/test/reports.test.ts`, `packages/shared/src/report.test.ts`). Not data. |
| | Schema | n/a | The column-list test pins the tables; it passes. |
| No real polling units | The shape of a real unit code (four groups of digits and slashes) | 0 | Every unit is a `SIM-#####` code from the organisers' set. |
| No accusations against named people | Personal names in test data | By design | `eval/data/masking_cases.csv` holds invented name pairs, marked, to test masking. `apps/api/test/masking.test.ts` likewise. No real public figure was used on purpose; a native speaker has not checked that none matches a known person. |
| Humans decide; no delete | Route review | n/a | `docs/SECURITY.md`, section 16: no route deletes a report, and no export precedes review. |
| English only | Documents, comments, commit messages | n/a | English. Hausa, Yorùbá and Igbo appear only as language names and labels. |

**One open hit, known since 1 Dec, in the history and not in the tree:** the commit `5afc996` on the prompt 02 branch holds a manifest with sentences from the public Pidgin news corpus, which name real politicians and parties. A later commit removed them from the tree. Publishing the history as it stands would publish them. The decision of 1 Dec stands: squash that branch on merge, then run the history checks of section 4 again.

Two points need Tofa's ruling: the squash (how and when), and whether the invented names in the masking test data should get a native speaker's eye first.

## 4. Before the repository goes public

The parts a tool can run, run today. Each must run again on the day, after the merges.

| # | Check | Result on 2 Dec 2026 |
| --- | --- | --- |
| 1 | Secrets scan over the full history | Pass. gitleaks 8.21.2, every branch, with `.gitleaks.toml`: no leak. The one exception in that file covers model names in fields called `key`; without it the default rules flagged 38 such lines on the first scan and nothing else. |
| 2 | Audio in the repository or its history | None. No file with an audio extension was ever added on any branch. |
| 3 | `.env`, key files, model weights, database dumps in the history | None. The only match is `.env.example`. |
| 4 | Licence and attributions | `LICENSE` is Apache-2.0. `NOTICE` names the organisers' material, the fonts, each model and each corpus. The README states CC BY 4.0 for documents and the team's data. `npm run licence:audit` passes. |
| 5 | Commit messages and contents the team might regret | One subject line begins "wip:". Nothing else stood out in a search of subjects. Commits use a GitHub no-reply address (S11.2): one address across every branch. **Not read:** every diff in the history, line by line. |
| 6 | README on GitHub | Not checkable before a push. Locally: each relative link and image path in the README points at a file that exists (checked by script). |
| 7 | History holds public-corpus sentences | **Open.** See section 3. |
| 8 | Largest files in the history | Under 350 KB each (result files and design images). No weight file, no archive. |

S11.1 to S11.8, for Tofa and Bunmi, since a tool cannot see them: two-factor sign-in on both GitHub accounts (S11.1); the participant agreement and IP terms read (S11.4); consent records kept outside the repository (S11.6; correction of 26 Dec 2026: none exists, because the speakers agreed verbally); a trade mark look at the name before any launch (S11.8).

## 5. The demo script against the app as built

`docs/DEMO_SCRIPT.md` is an outline. Each beat it lists matches a screen that exists:

| Beat | Screen or step | Exists |
| --- | --- | --- |
| Moment 1, offline to dashboard | Observer "New report", the offline pill, the queue | Yes. Not yet run on a phone. |
| The coordinator reviews | Review desk: audio beside transcript, confirm, correct, reject with a reason | Yes |
| Moment 2, tamper evidence | A database edit, the Integrity page, the receipt check | Yes. Passed on the composed stack on 2 Dec (`docs/fresh-clone-test.md`). |
| Results per language | A table to show on screen | The table exists; its per-language rows are empty until the test set is scored. |

One thing the script should say, which it does not yet: for a voice report the suggestion takes a few seconds, longer on the CPU models, so the video needs either the GPU models or a cut.

## 6. Reminders for the day

Submit on Sun 13 Dec before noon WAT. Confirm receipt with the organisers. Keep the laptop setup untouched until Demo Day ends.
