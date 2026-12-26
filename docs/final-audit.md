# Final audit before submission

Date: 25 Dec 2026. Branch: `chore/14-final-audit`, off `chore/13-close-out` (45b3fa6). Tool: Claude Code (Opus 5.6). Nothing was pushed, and nothing changed on Azure.

**Who checked.** An AI tool that did not write this code in the same session. A second agent, with no view of earlier sessions and no hint of the first one's findings, did the security review on its own local stack. No person outside the team has reviewed the system. "Passed" means the check ran on 25 Dec and passed.

**Result.** Both demo moments run. Eight defects are fixed, each code fix with a test. Finding 1 is serious, open and Tofa's to decide before the repository goes public. The hosted demo runs older code, so it has none of these fixes.

**Since then (26 Dec 2026).** Findings 1 and 10 are fixed on `chore/15-prose-and-finish`. The text below stays as found on 25 Dec, with each change dated. The hosted demo still runs the older code.

## 1. Findings

### Fixed on this branch

| # | Severity | Defect | Fix | Commit |
| --- | --- | --- | --- | --- |
| 2 | High (demo moment 1 on a laptop) | A voice report in the Docker setup waited one to two minutes for its AI output. PyTorch started 16 threads inside a limit of 4 CPUs. The same Hausa clip, nothing else running: 87.8 and 106.1 s before, 2.9 and 2.7 s after. | `OMP_NUM_THREADS` follows the CPU limit in `docker-compose.yml` | 39e6694 |
| 3 | Medium | With `OBSERVER_PORT` or `DASHBOARD_PORT` changed, as the README allows, invite links made in the dashboard opened the dashboard. | The web build gets the observer app's address | 2aca4e3 |
| 4 | Medium (S1.7, S2.3, S3.5) | `/v1/session/`, with a slash at the end, skipped the limits per address. One client could then use up the API's own limits and block sign-in, enrolment and uploads for everyone. | nginx matches each form that Express answers | f991a6f |
| 5 | Medium (S10.2, S4.5) | The API container held the database owner's password, which can switch off the audit log's triggers. | Only the one-off steps get it. The README's command for more accounts now uses `setup` | 2318569 |
| 6 | Medium (S5.5, red line on names) | A masked export kept names such as "Chief MUSA BELLO", "Mr A. Bello" and "Officer: Musa Bello". | Wider rules in `masking.ts`. The masking evaluation scores the same before and after | a9d86b1 |
| 7 | Low (S6.5) | One speech adapter could fall back to a pickle file. The file in use is a safetensors file, so nothing unsafe loaded. | The load stops when there is no safetensors file | 1ddc7cd |
| 8 | Low (S9.1) | Four Python tools had no version. | Pinned | 1ddc7cd |
| 9 | Low | `docs/demo/moment-2.md` said the receipt check fails after an edit to an early log entry. It passes, because the check starts at the receipt's own entry. | Text corrected after a run of both cases | 2fab60e |

### Open: Tofa decides

These touch the audit log, the signed payload or sign-in, where the brief says stop.

| # | Severity | Defect | Smallest fix |
| --- | --- | --- | --- |
| 1 | **High** (red line 5, S4.9) | **The public audit log links each report to the phone that filed it.** Each `report.received` entry holds the signature and the hash it covers. From those two, anyone can compute the device's public key, and the device id is the hash of that key. Run twice, with no sign-in: 33 of 33 and 30 of 30 reports matched. The reader learns which reports share a phone, and when each was filed. With a masked export the reader also gets the polling units, by a second route through the payload hash. The log holds no name. | Log a hash of the signature in place of the signature, and a keyed hash of the device id. About 20 to 40 lines and tests. It changes the audit entry format. Entries already written keep the link, so a demo database needs a fresh start. Until then the documents state the gap. **Fixed 26 Dec 2026**, and wider than this row asked. The log holds a hash of the signature, and a keyed hash of the device id on `device.enrolled` and `device.revoked`. A `report.received` entry holds no hash of the device, because one value per phone would group its reports. **Correction:** the second route also needed no export for a voice report whose recording had been deleted, since the log then holds the recording's hash. It gave the polling unit too. A test repeats all three attacks: 0 of 12 reports matched, against 12, 6 and 6 on the old format. Entries written before the fix keep the link, so each demo database starts fresh (`docs/ARCHITECTURE.md`, section 9) |
| 10 | Medium (S4.6) | A signed report whose capture time has more than three decimals of a second passes, and then sets off a tamper alarm that never clears. It takes an enrolled phone with altered software. | Accept at most three decimals. 1 to 3 lines, in the signed payload's schema. **Fixed 26 Dec 2026** that way (`docs/ARCHITECTURE.md`, section 9) |
| 11 | Low (S3.5) | No limit per session exists. The requirement asks for one. | About 10 lines in the session guards, or change the requirement |
| 12 | Low (S2.3) | Twenty password guesses sent at the same moment all get an answer before the account locks. In sequence it locks after five. | Count the attempt before the hash. About 5 lines |

### Known limits, recorded and not fixed

| # | Severity | Limit |
| --- | --- | --- |
| 13 | Medium | With 5,000 newer reports in the database, an older one opens as "not found" and drops out of exports, with no notice. The database keeps it. One phone at its own limit needs about four hours to file that many. |
| 14 | Medium (demo) | The CPU models gave the video's Hausa clip a transcript, a poor translation and no category or severity. `docs/DEMO_SCRIPT.md` says moment 1 shows all four. An English spoken report got logistics delay, severity 2. The hosted demo runs the same models. The script now says so. |
| 15 | Low (S5.4) | Two kinds of recording outlast the retention window: one whose AI job never finished, and one whose report failed to store after the file was written. |
| 16 | Low (S3.1) | A NUL character, half a surrogate pair or a broken encoding gives `500` in place of `400`. The answer leaks nothing. A phone would retry such a report without end. |
| 17 | Low (S3.3) | The two-minute limit trusts the times inside the file. A crafted 30-minute file was accepted. The model service counts the audio again and refuses it. |
| 18 | Low | The limits for the whole API count requests before the signature check, so several addresses together can fill them. |
| 19 | Low (S4.6) | The tamper check does not see a revoked phone switched back on, a polling unit moved, a coordinator made admin, or an audio path cleared with no log entry. The API's database role has more rights than it needs on `coordinators`, `polling_units`, `devices` and `ai_outputs`. |
| 20 | Low (S6.4) | The API and web containers have no memory, CPU or process limit. `ffprobe` runs in the API container with a time limit only. |
| 21 | Low | The CSV guard misses a fullwidth equals sign and a cell that starts with a line break. No spreadsheet program was tried. |
| 22 | Low (S5.5) | Masking still misses a name after a comma, on the line below its title, or longer than three words. |
| 23 | Low (S9.1, S9.2) | Python packages that others pull in are not pinned. In CI, `pip-audit` reports and does not fail the run. |
| 24 | Low | In Docker, the demo step suggests `npm run coordinator:create` to reset a password. Quick start A needs no Node; the README has the Docker form. |
| 25 | Info | The answers `400` and `413` that nginx makes itself carry no security headers. Two reports can each be merged into the other. |

## 2. Quality checks

| Check | How | Result |
| --- | --- | --- |
| Quick start A, fresh clone | Empty folder, own project name, ports 5434, 6173 and 6174, CPU models | Passed, **in part**. The API and web images were built. The model service image and the 4.6 GB of weights came from this laptop's cache, because no download was agreed. `up -d --no-build` stood in for `up --build`. Demo data was ready about 16 s after the start |
| Knowledge the README lacked | Same run | A second copy on one machine needs `docker compose -p <name>`. Changed ports broke invite links (finding 3) |
| Quick start B, fresh clone | Second empty folder, port 5436, `npm ci` from the npm cache, each command as written, `AI_WORKER=false` | Passed: migrations, 900 units, key, three dev servers, demo data, tamper check. The dev servers were checked by request, not in a browser |
| API tests | `npx vitest run --project api` | 409 passed, 15 files |
| Shared, observer, dashboard tests | `npx vitest run --project ...` | 172 passed, 14 files |
| Python tests | `pytest services/ai/tests eval/bakeoff/tests`; `pytest eval/tests` | 96 and 27 passed |
| Lint, types, build | `npm run lint`, `typecheck`, `build`; `ruff check services/ai eval scripts` | Passed |
| Licence audit | `npm run licence:audit -- --check` | Passed: 338 npm and 70 Python packages, 10 models, 3 datasets, 5 written exceptions |
| `npm run docs:check` | As written | 2 of 16 open: `docs/SECURITY.md` and `docs/AI_ASSISTANCE_LOG.md`. Both wait for Tofa's sign-offs |
| Links and paths | Script over 59 documents, 1,198 references | None broken in `README.md`. 47 elsewhere name no file: the organisers' template paths, local folders outside git, and result files that were never made |
| External links in `README.md` and `docs/` | One request each | All answered |
| Commands | Each `npm run` name against `package.json`; both quick starts run | Names exist. Commands that need the GPU, a model download, Azure or an HTTPS tunnel were **not run** |
| Stored evaluation results | None rerun | **Not checked**: a rerun needs the full test-set manifest and the GPU |

### Browser

Headless Chrome on the composed stack, at 320, 390 and 1280 px, on the fixed code. The microphone played a public Hausa clip.

| Step | 320 | 390 | 1280 |
| --- | --- | --- | --- |
| Sign-in; empty form, wrong password and no network each give a clear message | Sign-in only | Passed | Sign-in only |
| Invite, enrolment, the code leaves the address bar | Passed | Passed | Passed |
| A used invite is refused | Not run | Not run | Passed |
| Typed report | Passed | Passed | Passed |
| Voice report offline: held, survives a reload, sends by itself 0.4 to 0.6 s after the network returns | Passed | Passed | Passed |
| The phone keeps no words or audio after sending; the key cannot be exported | Passed | Passed | Passed |
| Receipt valid, matches the checkpoint, checks on `/verify` with no sign-in | Passed | Passed | Passed |
| Queue, correction, rejection only with a reason, audio and AI output on the desk | Passed | Passed | Passed |
| The phone shows the outcome and the reason | Passed | Passed | Passed |
| Masked export, CSV and JSON | Passed | Passed | Passed |
| Integrity check, checkpoint, sign-out | Passed | Passed | Passed |
| No request to another origin, no sideways scroll | Passed | Passed | Passed |

After five wrong passwords the page reads "Too many attempts. Wait a few minutes, then try again." (390 px). **Not checked:** a real phone, Safari, Firefox, a screen reader, and sending in the background.

### Demo moments

- **Moment 1, offline to dashboard: passed, with finding 14.** The video's synthetic Hausa clip, 9 s long: held offline, sent 0.4 s after the network returned, AI output about 4 s later. No category or severity. Run on a laptop with network emulation, not on a phone.
- **Moment 2, tamper evidence: passed**, both variants and section 7 of `docs/demo/moment-2.md`. The dashboard named the changed field and never showed the words. The receipt stayed valid on the phone, on `/verify` and with `npm run receipt:verify`. The API's role and the owner were both refused on the log. With the trigger off, the check found the edited entry.

## 3. Repository, history and secrets

| Check | Result |
| --- | --- |
| gitleaks 8.21.2, offline, over the history of `release/submission`, `chore/13-close-out` and this branch, and over the files of this branch | No leaks |
| Commit 5afc996 in the branches meant for GitHub | In none of `main`, `release/submission`, `chore/11` to `chore/14` |
| 500 corpus sentences from that commit, searched in each version of each file and in the commit messages | 0 matches in `release/submission` and in this branch. The search found them in 5afc996, so it works |
| Text of clip ig-002 and of the other volunteer clips, same search | No transcript and no translation. The log says in words what the speaker of ig-002 refers to |
| Audio or video files ever added | One: `docs/demo/plainsight-demo.mp4`, made with synthetic voices |
| Commit addresses | GitHub no-reply addresses only |

**Never push these.** Commit 5afc996 is still in `chore/10-submission-day`, `chore/10-submission-day-work`, `feat/02` to `feat/08`, `fix/08-followups`, `fix/ai-natural-speech`, `feat/stt-providers` and some `claude/` branches. Push branches by name; never use `git push --all` or `--mirror`.

### Dependencies

- `npm audit`: one low advisory, `minimatch`, a development dependency. The CI step at level high passes.
- `pip-audit` 2.10.1: `transformers` (one, high), `filelock` (30, moderate and low), `setuptools`, and `pip` in the image. By their descriptions none can be reached through this service. The reasons are in `docs/SECURITY.md`, section 14, prompt 14. `transformers` 5.25.0 has the fix. The audit did not make the upgrade: it would need the models measured again.
- Models: each revision is a full commit hash, `trust_remote_code=False` throughout, safetensors forced since finding 7.
- The result of the CI workflow on GitHub: **not checked**, `gh` is not installed here.

### Red lines

Each rule of `docs/RED_LINES.md` against the tracked files, with `git grep`.

| Rule | Search or check | Result |
| --- | --- | --- |
| Nonpartisan | Names and initials of registered parties; names of well-known politicians | No party name. The initials matched only "WCAG 2.2 AA" and an audio format. "Obi" and "Yakubu" appear as common names in invented masking examples |
| No live systems | INEC addresses and portals; each outside host in the code | None. The code contacts the model hub, the PyTorch index, a public service that returns the deployer's own address for the SSH rule, and Azure only when set |
| Synthetic, public or authorised data | Voter card, identity and bank numbers; each dataset | None. The manifest holds seven rows with no text and `consent_public = no` |
| No reporter identity | Phone numbers, email addresses, database columns | None. Two example addresses. The column test passes. **But see finding 1** (fixed 26 Dec 2026) |
| No position that endangers observers | Coordinates, position calls, the shape of a real unit code | None in data or code. Unit codes are all `SIM-#####` |
| No accusations against named people | Exports masked by default | Passed since finding 6, with the limits of finding 22 |
| Humans decide; nothing is deleted | Each route; each `DELETE` | No route deletes a report. The one `DELETE` route is sign-out |
| Limits stated; no approval claimed | `README.md`, `docs/SAFETY_AND_LIMITATIONS.md` | Present |
| English | Documents, comments, commit messages | English |
| AI use disclosed | `docs/AI_ASSISTANCE_LOG.md` | Present. 25 earlier entries say PENDING |

## 4. Hosted demo, read-only

Plain requests on 25 Dec at 17:42 UTC. No password, no report, no load. Both addresses gave the same result.

| Check | Result |
| --- | --- |
| Health | `200`, version 0.1.0 |
| Headers | All six, and HSTS. Microphone allowed on the observer app only |
| TLS | 1.2 and 1.3 accepted, 1.0 and 1.1 refused. Certificate valid to 22 Mar 2027. HTTP redirects to HTTPS |
| SSH and other ports | 22, 4000, 5432, 5433, 8000, 8080, 8081 and 2019 closed or filtered |
| Reports, audio, devices, integrity, export with no session | `401` each |
| `/.env`, `/.git/config` | The app's own page, no file |

Findings 1, 4, 5 and 6 are in the code it was built from. They were **not tested there**. The audit did not confirm the deployed commit.

## 5. Each requirement of `docs/SECURITY.md`

R: the independent reviewer's run on the local stack, or the named tests read by the reviewer and passed in the suites above. A: this session's own run. The state is the one after the fixes.

| Requirement | Result | Note |
| --- | --- | --- |
| S1.1 to S1.6 | Passed (R, A) | Enrolment also in the browser |
| S1.7 | Passed (R, A) | Finding 4 fixed |
| S2.1, S2.2 | Passed (R) | |
| S2.3 | Part | Finding 12 |
| S2.4 to S2.7 | Passed (R) | |
| S2.8 | Not built | Stated since prompt 08 |
| S3.1 | Part | Finding 16 |
| S3.2 | Passed (R) | |
| S3.3 | Part | Sizes refused; finding 17 |
| S3.4 | Passed (R) | |
| S3.5 | **Not met** | Per device and per address passed; per session does not exist (finding 11) |
| S3.6 to S3.10 | Passed (R) | |
| S4.1 to S4.4 | Passed (R) | |
| S4.5 | Passed (R, A) | |
| S4.6 | Part | Works in moment 2; findings 10 and 19 |
| S4.7, S4.8 | Passed (R, A) | |
| S4.9 | **Not met** in effect | No text and no name in the log; finding 1. Met since 26 Dec 2026 for entries written after the fix |
| S5.1 to S5.3 | Passed (R, A) | |
| S5.4 | Part | Finding 15 |
| S5.5 | Part | Findings 1 (fixed 26 Dec 2026) and 22 |
| S5.6, S5.7 | Passed (R) | |
| S5.8 | Passed (A) | History search above. The demo video was not watched |
| S6.1 to S6.3 | Passed (R, A) | |
| S6.4 | Part | Finding 20 |
| S6.5 | Passed (R, A) | Finding 7 fixed |
| S6.6, S6.7 | Passed (R) | The old row on Azure is corrected |
| S7.1, S7.2 | Passed (R, A) | |
| S7.3 | Part | Finding 25. HSTS seen on the hosted demo |
| S7.4 to S7.7 | Passed (R, A) | |
| S8.1, S8.4 | Passed (R) | |
| S8.2 | Passed (A) | gitleaks |
| S8.3 | Part | PostgreSQL listens on this machine only. Whether two databases share a password was not checked |
| S9.1 | Part | Findings 8 (fixed) and 23 |
| S9.2 | Passed (A) | Justified in writing |
| S9.3 | Passed (A) | |
| S9.4 | Part | Images pinned. `db` starts as root, as stated |
| S10.1 | Passed (A) | Hosted demo |
| S10.2 | Passed (R, A) | Finding 5 fixed |
| S10.3 | Part | Synthetic data by design; the stored data was not seen. The demo stays up until the finale |
| S10.4 | Passed (R) | |
| S11.1, S11.4, S11.8 | Not re-run | Account settings, the participant agreement and the trade mark search are for Tofa and Bunmi |
| S11.2, S11.3, S11.5, S11.6 | Passed (A) | On the tracked files and the commit addresses. Added 26 Dec 2026, for S11.6: the check found no consent record in the repository. None exists outside it either, because the test-set speakers agreed verbally |
| S11.7 | Part | The log is complete; sign-offs are open |

**Rows of section 14 not re-run:** checks on a real phone or in Safari, `docker compose` with the GPU, the local copy of the HTTPS setup of 18 Dec, `caddy validate` and `shellcheck`, the evaluation harness, and the key-service calls that need an Azure key.

## 6. Routes

The reviewer read each route and called it. No route lacks its check. Error bodies held no stack trace, SQL, path or host name.

| Routes | Access | CSRF and origin | Limits and input |
| --- | --- | --- | --- |
| `GET` health, polling units | Public | Not needed | Per address |
| `GET` keys, checkpoint, checkpoints, audit entries | Public | Not needed | Per address and for the API; finding 1 (fixed 26 Dec 2026) |
| `POST /v1/session` | Password | Origin | Per address, per name, for the API; findings 12 and 16 |
| `POST /v1/devices` | Unused invite | Not needed: no cookie | Per address, for the API |
| `POST /v1/reports` | Device signature | Not needed: no cookie | 64 KB of payload, 5 MB of audio, type by first bytes; per address, per device, for the API; findings 10, 15 to 18 |
| `GET /v1/reports/status` | Signed request with time and nonce | Not needed: no cookie | Per device |
| `GET` session, reports, report, audio, integrity | Session | Reads only | Per address; findings 11 and 13 |
| `POST` reviews, exports, integrity check; `DELETE` session | Session; admin for an unmasked export | Both | Per address; finding 11 |
| `POST` invites, revoke, checkpoints; `GET` devices | Admin | Both on each `POST` | Per address |

## 7. Not checked

- The first download and build of the model service image, and the GPU setup.
- A real phone, Safari, Firefox, background sending.
- The hosted demo behind its sign-in, and its deployed commit.
- The CI result on GitHub.
- The evaluation numbers, beyond the masking comparison of finding 6.
- Load, and fuzzing of `ffmpeg` and `ffprobe`.
- The CSV files in a spreadsheet program.
- The organisers' email and Slack: the tool cannot read them.
