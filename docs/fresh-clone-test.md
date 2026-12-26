# Fresh-clone test

Prompt 08, step 6: clone the repo into a new folder, follow the README quick start and nothing else, and record each command, each wait and each stumble.

**Who ran it.** Claude Code, on 2 Dec 2026, on the development laptop (Windows 11, 32 GB of memory, Docker Desktop 29.9.1 with 15.5 GB given to Docker). **This is not the test the prompt ends with.** A person outside the team, with the README alone and nobody helping: Not run. The team had no participants and recruits none before submission. So the README is proven for the tool that wrote it, on one laptop, and not for a newcomer. The same containers have run on a second machine with no GPU since 22 Dec 2026, the hosted demo, installed by script and not by the README's steps.

## 1. What was run

Quick start A of `README.md` (the whole stack in Docker, CPU models), from a clone of the branch `feat/08-docs-fresh-clone` in a new, empty folder.

| Step | Command | Result | Wait |
| --- | --- | --- | --- |
| 1 | `git clone --branch feat/08-docs-fresh-clone <repo> plainsight`, then `cd plainsight` | Cloned at commit `0dbea28`; updated to `55faffd` after the fixes in section 3 | Seconds |
| 2 | `cp .env.example .env` | Done | None |
| 3 | Set `POSTGRES_PASSWORD` and `API_DB_PASSWORD` in `.env` | Two passwords of 24 hex characters, generated for this run | None |
| 4 | `docker compose up --build -d` | All containers started. See the two changes for this laptop below. | About 8 minutes from the command to "Plain Sight demo data is ready" |
| 5 | `docker compose logs demo` | Printed the dashboard address, the username `demo-admin`, a random password and three invite links | None |
| 6 | Sign in on the dashboard; open a report; press Confirm | Seven synthetic reports in the queue, each with an AI suggestion. "Saved. The report is confirmed." | None |
| 7 | Open an invite link; "Set up this phone"; choose a polling unit; type a report; "Save report" | The browser enrolled. "My reports" showed "Received, in review" and a receipt with "Signature valid". | Seconds |
| 8 | Back on the dashboard | The new report was in the queue with a category, a severity and a confidence score | About 1 second for a typed report |

**Two changes for this laptop, which a reader's machine does not need.** The development database of this project already runs here under the Compose project name `plainsight`, on port 5433, and another PostgreSQL holds 5432. So the run used `docker compose -p psfresh ...` and set `POSTGRES_PORT=5434`, `OBSERVER_PORT=6173` and `DASHBOARD_PORT=6174` in `.env`. Otherwise the run followed the README's own commands and ports as written. The port variables are the ones the README names for a taken port.

**What the 8 minutes leave out.** The three images had been built once already on this laptop, before the clone, so step 4 reused Docker's build cache. That first build took about 16 minutes here, about 12 of them the operating-system packages for `ffmpeg`, which downloaded slowly. A first run on a reader's machine therefore takes the build time plus the model download. On this line the 4.6 GB of weights downloaded and loaded in about 7 minutes.

## 2. Measured on this run

| What | Value |
| --- | --- |
| Model weights downloaded (CPU models) | 4.6 GB |
| Images | `web` 92 MB, `api` 1.03 GB, `ai` 2.81 GB, plus the stock PostgreSQL image |
| Memory in use after a few reports | Model service 4.2 GB, API 165 MB, database 49 MB, web 29 MB |
| Model service, second start (weights on disk) | Healthy after 45 seconds |
| Typed report, upload to suggestion | About 1 second |
| Voice report, upload to suggestion, CPU models in the container (4 CPUs) | 9 to 20 seconds for one public clip of about 10 seconds per language, one run each. Slower than the laptop's own CPU timing in `eval/results/performance_cpu.json`, which ran outside a container. |

The voice clips were one public test clip per language, sent by `eval/pipeline/run.py` through the web container. The model service transcribed all five and translated Hausa, Yorùbá and Igbo; the triage model gave no suggestion for any of the five, as it often does for text unlike its training data. The script prints lengths and labels, never the text.

## 3. Stumbles, and what was changed

| # | Stumble | Fix |
| --- | --- | --- |
| 1 | Found while building, before the clone: `docker compose up -d db`, the development command, failed for a `.env` written before prompt 08: Compose refused the whole file because `API_DB_PASSWORD` was required. | The variable is optional when Compose reads the file. The `setup` step checks it and prints what to set. |
| 2 | The web manifest was served as `application/octet-stream`. | nginx now sends `application/manifest+json`. |
| 3 | An upload over the size cap got nginx's HTML error page. | nginx answers `413` in the API's JSON error format. |
| 4 | The README said 16 GB of memory and 20 GB of disk. | Replaced with the figures measured above, with headroom. |
| 5 | The review desk's "Queue" back link was the browser's default blue. | It takes the design's link colour. A test pins it. |
| 6 | `.env.example` asked for a `SESSION_SECRET` that no code reads. | Removed. |

| 7 | Seen, not hit: a report filed before the models had loaded would have ended as "The AI check failed" for good, which is why the demo step first waited for the model service. | Fixed in a follow-up the same day: such a job now waits in the queue, and the demo step no longer waits. Section 7 has the re-run. |

After fixes 2, 3 and 5 the run updated the clone, rebuilt the web image and repeated the checks in section 4 on the rebuilt container.

## 4. Checks on the composed stack

- **Headers** (`curl -I` on both apps): the full Content Security Policy, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`; `Permissions-Policy` allows the microphone on the observer app only and denies camera and geolocation on both.
- **Ports** (`docker ps`): only the web container (two ports) and the database publish a port, both on `127.0.0.1`. The API and the model service have none.
- **Users**: `api` runs as `node`, `web` as `nginx`, `ai` as `ai` (uid 10001). The signing key file is mode 600 in a folder of mode 700.
- **Limits per address**: twelve wrong sign-ins in a row gave five `401` and then `429`.
- **Logs** after the walkthrough: no IPv4 address in the API's or the web server's output, no report text, no audio path, and no warning that the API runs as the database owner.
- **No third-party request**: headless Chrome loaded the observer app and made no request to another origin. The service worker registered and filled its cache.
- **Demo moment 2**: the run changed a stored report's polling unit in the database as the owner. `tamper:check` and the dashboard's Integrity page both named the report, the log entry and the signed and stored values. The receipt still read "Signature valid" on the observer's side. After the run restored the row, the check passed again.
- **Demo moment 1** (airplane mode on a phone): not run. It needs a phone and an HTTPS tunnel.

## 5. Not run

- A person outside the team following the README.
- A second machine; a machine with no GPU; macOS or Linux.
- The GPU override file (`docker-compose.gpu.yml`) end to end. The image builds (section 7); the stack was stopped before the GPU models had downloaded.
- A recording made in the browser. The test browser has no microphone; voice went in as public clips through the same upload route.
- A phone.
- Safari. The dashboard's `Secure` cookie is expected to fail there on `http://localhost`; the README says so, and nobody has confirmed it.

## 6. Screens compared with the design

The screenshots in `docs/screenshots` were taken from this stack at 1280 px (dashboard) and 390 px (observer app), and set beside `design/screens/png`. Differences seen, for Tofa and Bunmi to accept or to raise on the design canvas. This list leaves out differences in content only (other reports, other times).

Dashboard:

1. **Queue, top bar.** The "Log intact" pill and "Export reviewed" sit under the title on the left. The design puts them at the top right.
2. **Queue, filters.** Five labelled drop-downs in their own row (State, LGA, Category, Status, Language). The design has three compact filters on the tab row.
3. **Queue, rows.** Each row carries a "Not reviewed" chip and a longer line of details (captured and received times). The design shows a chip only for linked reports and manual review.
4. **Sidebar.** No "Export" entry: export is the button on the queue. The "Signed in as" line and "Sign out" were not in the first 860 px of the page in the screenshot.
5. **Review desk.** A "Fix the English text" link sits above the buttons; the design has none. For a typed report the model line names the triage model only.
6. **Review desk, back link.** Was default blue. Fixed in this prompt (section 3, row 5).
7. **Integrity alarm wording.** Differs from the canvas on purpose (decision of 2 Dec, red line 4).

Observer app:

8. **Join.** No language row (decision of 1 Dec: the catalogue is English only). The headline is set in Andika; the design uses Bricolage Grotesque.
9. **New report.** Two tabs, "Report" and "My reports"; the design has a third, "Settings". The line under the button reads "Up to 2 minutes." without "Works with no network." The foot line reads "No name. No location." without "Signed on this phone." The language row reads "Not set" until the observer chooses.
10. **Receipt.** The QR code is far denser and larger, because it holds the whole receipt, and it pushes the buttons below the first screen. The figures (log entry, fingerprint) are set in Andika; the design uses Bricolage Grotesque for them.
11. **Typed report.** "Save report" sends at once. The design has a "Check and send" screen (`observer-04`); this run did not reach it on the typed path.

The design audit of prompt 07 measured spacing, tap targets, focus and contrast and logged no open bug; the list above is what a person sees with the two images side by side.

## 7. Follow-up runs, later on 2 Dec 2026

**Quick start B (development setup), from a second empty folder.** Clone of the branch `fix/08-followups`. Each README command ran in order: `cp .env.example .env` with the passwords filled in, `npm ci`, `docker compose up -d db`, `npm run db:migrate` (8 migrations, the API role), `npm run db:seed` (900 units), `npm run key:generate`, `npm run dev`, then `npm run demo:seed` in a second terminal. The API answered through both dev servers and the seed printed its lines. Then the README's checks: `npm test` (375 passed), `npm run lint`, `npm run typecheck`, `npm run build`, `npm run licence:audit` and `npm run tamper:check` all passed. No stumble. As in section 1, the run used another Compose project name and port 5434 for the database, plus `API_PORT=4100` and `AI_WORKER=false` (this run started no model service, so the seeded reports stayed "With the AI").

Not covered by that run: the sign-in and report flow in a browser against the dev servers (it ran against the composed stack in section 1), and `npm run dev:ai`, which needs the Python environment.
**Jobs wait for the model service.** On a stack started with the GPU override, the demo data was ready 22 seconds after `docker compose up`, with the images already built. The model service was still loading. The job table then held seven jobs, all queued, none with an attempt spent, and the API's log showed one call a round with the state "waiting". Before the fix those reports would have ended as "The AI check failed". Not seen on that stack: the jobs completing once the service answered, because the stack was stopped first. Three tests cover that half (`apps/api/test/jobs.test.ts`).

**The GPU image.** It built on the third attempt: 10.4 GB, about 11 minutes with a build cache. The first attempt stopped when a downloaded package did not match the hash its index publishes; pip refused it, and the build bypassed nothing. The second stalled on a large download. The image's install step now keeps finished downloads between attempts. The stack was then started and stopped on Tofa's word after 1.7 GB of about 17 GB of GPU model weights: the connection is paid mobile data. So the GPU container setup is **built, and not run end to end**.

**What all of this cost in data.** About 20 GB over the day, by image and volume sizes: about 2 GB for the first builds, 4.6 GB of CPU weights, 10 to 12 GB over the three GPU build attempts, 1.7 GB of GPU weights. None of it was agreed beforehand. The README now states the download sizes before the first command.
