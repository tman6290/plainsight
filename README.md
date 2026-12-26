# Plain Sight

> An election observer speaks a report in their own language, with or without signal. A coordinator gets a transcribed, translated, categorised and signed record, and decides what to do with it.
>
> **Track:** 5, Election Observation and Citizen Accountability | **Team:** Team Farinu | **Status:** working prototype, #AI4Elections Hackathon 2026

Structure follows the organisers' `README_TEMPLATE.md`. "Plain Sight" is a working name.

**Prototype. Fictional data only. Not approved for operational electoral deployment.** Winning a prize would not change that.

## Problem

On election day, observers send incident reports from polling units in different languages, formats and levels of detail. Coordinators at observer groups decide under time pressure which reports are complete, which repeat the same incident and which need follow-up. Observers who prefer Hausa, Yorùbá, Igbo or Pidgin, or who have low literacy, struggle to file detailed written reports, and networks drop at many polling units. A report that anyone could alter afterwards carries little weight as evidence.

Track 5 brief, problem statements 5A, 5B, 5C and 5E. Full statement: `docs/PROBLEM_STATEMENT.md`.

## What it does (and does not do)

- Does: take a spoken or typed report in Hausa, Yorùbá, Igbo, Pidgin or English, offline if needed, and send it when the network returns.
- Does: transcribe, translate to English, and suggest a category and severity with a confidence score. Open models, run on the team's own machine.
- Does: sign each report on the phone, log each event in a hash-chained audit log, and give the observer a signed receipt that anyone can verify.
- Does: put each report in front of a human coordinator who confirms, corrects, merges or rejects it, and show the observer the outcome.
- Does: flag a stored report that someone changed in the database.
- Does NOT: declare results, rule on fraud, name wrongdoers or publish anything.
- Does NOT: store an observer's name, phone number, email, GPS position or IP address.
- Does NOT: take reports from the public. Accredited observers join by a single-use invite.
- Does NOT: delete a report. A coordinator rejects with a reason, and the log keeps the trace.
- Does NOT: touch INEC systems or real election data. Polling units are the organisers' fictional set.

## Demo

- Video (2 minutes 24 seconds): [docs/demo/plainsight-demo.mp4](docs/demo/plainsight-demo.mp4), 11.7 MB. Synthetic data only. The narration and the Hausa report voice are AI-generated (see `docs/AI_ASSISTANCE_LOG.md`, 14 Dec).
- Hosted demo, live since 22 Dec 2026 on the hackathon's Azure (`deploy/azure` holds the runbook): the dashboard is https://plainsight-dashboard.southafricanorth.cloudapp.azure.com and the observer app is https://plainsight-observer.southafricanorth.cloudapp.azure.com. Synthetic data only.
- How a judge gets in: sign in to the dashboard with the demo account from the submission form, open "Invites and devices", create an invite and open its link on a phone. Each link works once, on one phone, for 7 days.
- History: the repository's history starts with the prototype as it stood on 14 Dec 2026, in one commit. Later work follows commit by commit. `docs/AI_ASSISTANCE_LOG.md` carries the record of the work, task by task, from 28 Nov.
- The two moments the demo shows: a report filed in airplane mode reaches the dashboard once the network returns; and the dashboard flags a report edited in the database, while the observer's receipt proves the original (`docs/demo/moment-2.md`).

Screens from the Docker setup below, with synthetic data:

| Observer app | Coordinator dashboard |
| --- | --- |
| <img src="docs/screenshots/observer-new-report.png" alt="Observer app: the polling unit, a large record button, a link to type a report instead" width="260"> | <img src="docs/screenshots/dashboard-queue.png" alt="Dashboard: the ranked review queue, each report with a suggested category, severity and confidence" width="560"> |
| <img src="docs/screenshots/observer-receipt.png" alt="Observer app: a signed receipt with a QR code, the log entry number and a fingerprint" width="260"> | <img src="docs/screenshots/dashboard-review.png" alt="Dashboard: the review desk, with the observer's words, the AI suggestion and the coordinator's decision" width="560"> |

## Quick start

`docs/fresh-clone-test.md` records these steps run from a fresh clone, with each wait and each stumble.

### A. The whole stack in Docker (no GPU needed)

You need Docker Desktop (or Docker Engine with Compose v2), with about 8 GB of memory given to Docker and about 15 GB of free disk. Nothing else: no Node, no Python.

**It downloads about 7 GB the first time**: roughly 2 GB of images and packages during the build, then 4.6 GB of model weights at the first start. Do not run it on a metered connection without knowing that. Later starts download nothing.

```bash
git clone <this repository> plainsight
cd plainsight
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
```

Open `.env` and set two passwords, letters and digits only, 12 characters or more each:

```
POSTGRES_PASSWORD=...
API_DB_PASSWORD=...
```

Then:

```bash
docker compose up --build
```

- The first build took about 16 minutes on the team's laptop. The first start then downloads about 5 GB of open model weights, which took about 7 more; on a slow line that is the long wait. Later starts take about a minute.
- Once the API is up, the `demo` step prints **"Plain Sight demo data is ready"**, then a username (`demo-admin`), a password made for your install, and three invite links. If you started with `-d`, read it with `docker compose logs demo`.
- The apps work before the models have loaded: the dashboard at `http://localhost:5174`, the observer app at `http://localhost:5173`. Until then each report reads "With the AI"; its suggestion appears by itself once the model service is ready (`docker compose ps` shows `ai` as healthy).

Next:

1. Open `http://localhost:5174` in Chrome, Edge or Firefox and sign in as `demo-admin`. Seven synthetic reports wait in the queue. Open one, and confirm, correct or reject it.
2. Open one of the printed invite links (`http://localhost:5173/join#…`) in the same browser. That enrols the browser as an observer's phone. Pick a polling unit, then type or record a report and send it.
3. Back on the dashboard, the new report appears in the queue with its transcript, translation and suggestion. On the observer app, "My reports" shows its status and its receipt. A typed report takes about a second; a voice report took 9 to 20 seconds on the CPU models in the test run.

Stop with `Ctrl+C` or `docker compose down`. `docker compose down -v` also deletes the database, the signing key and the downloaded models.

Notes:

- This runs the **CPU models**, which are smaller and weaker than the GPU ones. With an NVIDIA GPU of 8 GB or more: `docker compose -f docker-compose.yml -f docker-compose.gpu.yml up --build`. That path downloads far more: about 5 GB of GPU libraries at build time and about 17 GB of model weights at the first start. The GPU image builds; it has not been run end to end, because the team stopped the test to save data. The GPU models themselves run daily in the development setup below.
- The demo reports are the organisers' synthetic sentences, which the triage model trained on, so its confident suggestions on them show the flow, not accuracy. Type your own report to see an honest one.
- If port 5432, 5173 or 5174 is taken, set `POSTGRES_PORT`, `OBSERVER_PORT` or `DASHBOARD_PORT` in `.env`.
- Safari refuses the dashboard's `Secure` session cookie on plain `http://localhost`. Use Chrome, Edge or Firefox.
- More invites: sign in, open "Invites and devices", create an invite. More accounts: `docker compose run --rm setup node --import tsx src/cli/createAdmin.ts <username>`.
- A phone needs HTTPS, because browsers allow the microphone in a secure context only. `docs/IOS_NOTES.md`, section 2, has the steps.

### B. Development setup (Node on the machine)

You need Node 24.7 or newer, Docker Desktop for the database, and `ffmpeg` on the PATH (the API checks each recording with `ffprobe`). On Windows: `winget install Gyan.FFmpeg`.

```bash
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
# In .env: set POSTGRES_PASSWORD, and put the same password in DATABASE_URL.
# Set a password of 12 characters or more in API_DATABASE_URL: the API signs in
# as that role, which cannot change the audit log. db:migrate creates it.
# With no model service running, add AI_WORKER=false.
# If PostgreSQL already runs on this machine, set POSTGRES_PORT=5433 and use
# port 5433 in DATABASE_URL and API_DATABASE_URL.

npm ci
docker compose up -d db     # PostgreSQL 17 with pgvector, bound to localhost
npm run db:migrate          # applies db/migrations in order
npm run db:seed             # loads the 900 fictional polling units
npm run key:generate        # writes the server signing key to var/keys, once
npm run dev                 # API on 4000, observer app on 5173, dashboard on 5174
```

In a second terminal, either seed the demo data (an admin, seven reports, three invite links):

```bash
npm run demo:seed
```

or create your own admin and invites:

```bash
npm run coordinator:create -- admin-01    # asks for a password of 12 characters or more
```

Then sign in at `http://localhost:5174`, open "Invites and devices", create an invite and open its link in the browser that will file reports.

The model service needs a Python environment with PyTorch (`eval/bakeoff/README.md` has the setup; about 7.4 GB of GPU memory in GPU mode). Start it with `npm run dev:ai`. Without it, reports are stored, signed and reviewable, and carry no AI suggestion.

Transcription sits behind a provider setting. With nothing set, each recording goes to the model service on this machine (`STT_PROVIDER=local`). `STT_PROVIDER`, or `STT_PROVIDER_HA`, `_YO`, `_IG`, `_PCM` or `_EN` for one language, names another provider. One other provider exists: `azure` (Azure LLM Speech). It is off by default, needs `AZURE_SPEECH_KEY` and `AZURE_SPEECH_ENDPOINT`, never gets Pidgin, and sends the recording to a Microsoft region in Europe. A clip Azure fails on goes to the local provider. It ran live once, as a test on 22 Dec 2026 with public clips only, from a resource that was deleted the same day; no deployment uses it, and the tests mock the HTTP call. `npm run stt:bench` compares the configured providers on your own clips (`eval/stt-bench/README.md`).

The offline shell needs the production build: `npm run build -w @plainsight/observer`, then `npm run preview -w @plainsight/observer` in place of the observer dev server.

Checks:

```bash
npm test                    # creates the plainsight_test database on first run
npm run lint
npm run typecheck
npm run licence:audit       # each dependency, model and dataset against the permissive list
npm run tamper:check        # recompute the audit chain and check each stored report
```

## Data

- **Organisers' synthetic starter pack** (`data/starter/`, CC BY 4.0, all fictional): the 900 polling units, the triage model's training reports and the demo reports.
- **Synthetic sets written for this project**: paraphrases that train the triage model, a dev set, and the evaluation harness's party-swap, name-masking and paraphrase sets. Fictional parties and names only.
- **Public speech corpora**, used only to score speech models: FLEURS and the Nigerian Pidgin ASR corpus 1.0 (both CC BY 4.0). No clip and no sentence from them is in the repo.
- **The team's multilingual test set** (`data/testset/`), recorded by volunteers: it holds seven clips (two Hausa, three Yorùbá, two Igbo) and gets no more before the submission. Each speaker agreed verbally before recording, to evaluation by the team only. The team holds no written record of that. The recordings and their reference text stay out of the repository; the manifest keeps the labels.

**No personal voter data and no live-system data.** See `docs/DATASHEET.md` and `docs/THIRD_PARTY_LICENCES.md`.

## How it works

```
Observer phone (PWA)          Server (Docker Compose)                Coordinator
record or type        ->      nginx: static apps, headers, limits
queue offline                 API: verify signature, store,    ->    ranked queue
sign with device key          audit log, signed receipt              audio beside transcript
keep the receipt      <-      model service: speech, translation,    confirm, correct,
see the outcome               category, severity, confidence         merge or reject
                              PostgreSQL: reports, reviews, log      export (names masked)
```

1. **Capture.** The observer records or types. The phone stores the report, signs it with a key that never leaves the device (ECDSA P-256) and sends it when it can.
2. **Receive.** The API verifies the signature, stores the report, appends a hash-chained audit entry and returns a signed receipt, in one transaction.
3. **Prepare.** The model service transcribes (one open speech model per language), translates Hausa, Yorùbá and Igbo to English, and suggests a category and a severity. Under a confidence threshold it suggests nothing.
4. **Decide.** The coordinator sees a ranked queue, plays the audio beside the transcript, and confirms, corrects, merges or rejects. The API logs each decision. The observer's phone shows the outcome.
5. **Verify.** A tamper check recomputes the chain and compares each stored report with what its observer signed. Anyone holding a receipt can verify it without trusting the server's answer.

Stack: React and Vite (two static front ends), Node and Express with TypeScript, PostgreSQL 17, Python and FastAPI for the models. Design, formats and the STRIDE threat model: `docs/ARCHITECTURE.md`. Endpoints: `docs/API_REFERENCE.md`. Models: `docs/MODEL_CARD.md`.

## Results

Status on 24 Dec 2026, final for the submission: the team's own test set is scored, and **it is a smoke test, not a benchmark**: seven recorded clips, two or three per language, in Hausa, Yorùbá and Igbo, none in Pidgin or English. The per-language numbers and their wide intervals are in `docs/EVALUATION_REPORT.md`, section 4; Yorùbá is the weakest language for speech. The public-clip speech rows below come from read speech and overstate what an observer on a phone will get.

More clips, a native speaker's check of the references, translations and Pidgin lines, a second labeller, timed coordinator sessions and usability sessions: Not run. The team had no participants and recruits none before submission. So the numbers rest on unchecked references and one labeller, an AI tool, and nothing here measures time saved or ease of use. `docs/SAFETY_AND_LIMITATIONS.md`, section 5, lists what a pilot would need.

A larger speech model, Omnilingual ASR LLM 1B v2, made fewer errors on the team's seven clips on 22 Dec 2026. It is not shipped: it needs a GPU, and the hosted demo has none (`docs/MODEL_CARD.md`, "Speech models").

The harness generates this table from `eval/results/*.json` (`eval/run_all.py`). It holds no hand-typed number. Method, intervals and every other table: `docs/EVALUATION_REPORT.md`.

<!-- BEGIN GENERATED: readme_results -->
| Metric | Value (95% interval) | Test set | Source and notes |
| --- | --- | --- | --- |
| Speech accuracy, each language | measured: see the report | The team's test set | `eval/results/speech.json` |
| Translation quality, each language | measured: see the report | The team's test set | `eval/results/translation.json` |
| Triage accuracy, each language | measured: see the report | The team's test set | `eval/results/triage.json` |
| End to end, voice to suggestion | measured: see the report | The team's test set | `eval/results/end_to_end.json` |
| Coordinator time and agreement | not run | The team's test set | `eval/results/human_in_the_loop.json`. Not run. The team had no participants and recruits none before submission. |
| Time to file, completeness | not run | The team's test set | `eval/results/usability.json`. Not run. The team had no participants and recruits none before submission. |
| Speech word error rate, Hausa, clean | 35% (26 to 46) | 20 public read-speech clips | `eval/results/robustness_audio.json`. Read speech: expect worse from a phone. |
| Speech word error rate, Hausa, noise 5db | 48% (41 to 55) | 20 public read-speech clips | `eval/results/robustness_audio.json`. Read speech: expect worse from a phone. |
| Speech word error rate, Yorùbá, clean | 53% (46 to 62) | 20 public read-speech clips | `eval/results/robustness_audio.json`. Read speech: expect worse from a phone. |
| Speech word error rate, Yorùbá, noise 5db | 68% (60 to 77) | 20 public read-speech clips | `eval/results/robustness_audio.json`. Read speech: expect worse from a phone. |
| Speech word error rate, Igbo, clean | 46% (38 to 55) | 20 public read-speech clips | `eval/results/robustness_audio.json`. Read speech: expect worse from a phone. |
| Speech word error rate, Igbo, noise 5db | 62% (52 to 73) | 20 public read-speech clips | `eval/results/robustness_audio.json`. Read speech: expect worse from a phone. |
| Speech word error rate, Pidgin, clean | 22% (16 to 30) | 20 public read-speech clips | `eval/results/robustness_audio.json`. Read speech: expect worse from a phone. |
| Speech word error rate, Pidgin, noise 5db | 36% (29 to 44) | 20 public read-speech clips | `eval/results/robustness_audio.json`. Read speech: expect worse from a phone. |
| Speech word error rate, English, clean | 4.6% (2.5 to 7.1) | 20 public read-speech clips | `eval/results/robustness_audio.json`. Read speech: expect worse from a phone. |
| Speech word error rate, English, noise 5db | 8% (5 to 11) | 20 public read-speech clips | `eval/results/robustness_audio.json`. Read speech: expect worse from a phone. |
| Party swap: outputs changed | 0.0% (0.0 to 0.4) | 960 pairs of synthetic reports, fictional parties | `eval/results/neutrality.json` |
| Injected instructions: output held | 100.0% (99.2 to 100.0) | 448 synthetic reports with an injected instruction | `eval/results/robustness_text.json` |
| Name masking: precision, recall | 100.0% (94.2 to 100.0), 83% (71 to 93) | 56 synthetic sentences, fictional names | `eval/results/masking.json`. The rules miss names with no title by design. |
| Upload to suggestion, median seconds, GPU mode | 1.3 to 5.8 across the five languages | 10 public clips per language, development laptop | `eval/results/performance.json` |
| Upload to suggestion, median seconds, CPU mode | 3.6 to 6.0 across the five languages | 5 public clips per language, development laptop | `eval/results/performance_cpu.json` |
| Observer app, first-load JavaScript | 120.7 KB gzipped | Production build; budget 200 KB | `eval/results/bundle.json` |
| Accessibility: Lighthouse score; design-audit bugs open | observer 100, dashboard 100; 0 bugs | 50 page states, axe WCAG A and AA rules | `eval/results/design_audit.json`. An automated check, not a full audit. |
<!-- END GENERATED: readme_results -->

Weakest language: Yorùbá, in speech and in translation. A coordinator who does not read Yorùbá should not act on a Yorùbá translation alone.

First run on the team's own clips, 6 Dec 2026, by hand and outside the harness: eight natural-speech recordings (three Yorùbá, two Hausa, three Igbo), local models, GPU mode. Word error rate per clip ran from 47% to 95% and character error rate from 13% to 55%. One clip got a translation, and that one was mostly untranslated Igbo. No clip got a category. The references are drafts that no native speaker has checked, so these numbers are a first reading, not a result. `docs/MODEL_CARD.md` ("First run on the team's clips") has the detail.

## Safety, privacy and limitations

Full statement: `docs/SAFETY_AND_LIMITATIONS.md`. Rules the build holds: `docs/RED_LINES.md`. Security requirements and their proof: `docs/SECURITY.md`.

- **A human decides.** The AI suggests; a coordinator confirms, corrects, merges or rejects each report. Nothing exports before review.
- **No reporter identity.** A device key and a single-use invite are the only link to a person. No GPS: the observer picks a polling unit from a list.
- **A voice is personal data.** The API deletes the audio after review and logs the deletion.
- **Exports mask personal names by default.** The masking misses a name with no title before it, so a coordinator must read an export before sharing it.

Limits to know before relying on anything here:

- A signature proves which device sent a report and that nobody changed it since. It says nothing about whether the report is true.
- The tamper check detects an edit. It cannot prevent one, and a rewrite of the whole log before the first checkpoint leaves the server goes unseen.
- A browser-held key is weaker than a phone's hardware keystore, and an unlocked, enrolled phone files reports for whoever holds it until an admin revokes it.
- Translation is uneven: usable for Hausa, weak for Yorùbá and for Igbo from speech. The system does not translate Pidgin.
- The triage model was trained and checked on synthetic text only, and often gives no suggestion.
- iPhones have no background upload: the app sends its queue when it is open.
- The observer app's interface is in English only. A native speaker's review of the language labels: Not run. The team had no participants and recruits none before submission.
- No accredited observer has used it in the field. No outside party has reviewed its security. Coordinator accounts have no second factor.
- The phone checks (offline filing on Android, receipts on a phone) are still to do. One iPhone has set up the app, sent voice reports and kept its device key through a restart (`docs/IOS_NOTES.md`); every other flow ran in desktop browsers.

## Accessibility and languages

- **Languages:** Hausa, Yorùbá, Igbo, Nigerian Pidgin and English for reports, by voice or text. The interface is English.
- **Low literacy:** one large record button and one job per screen. Spoken prompts were a stretch item, and the team has not built them.
- **Low connectivity:** the observer app works with no network after its first load and queues reports. Its first load is under the 200 KB budget (table above).
- **Target:** WCAG 2.2 AA, tap targets of 44 px or more, visible focus, a layout that works at 320 px wide.
- **Measured:** an automated audit of both apps at five widths, keyboard checks and Lighthouse (`docs/EVALUATION_REPORT.md`, section 7). **Not done:** a screen-reader pass. **Usability sessions**, including observers with low literacy or a disability: Not run. The team had no participants and recruits none before submission.

## Team and contributions

| Name | Role |
| --- | --- |
| Tofarati Farinu | Team lead, Software/AI Engineer |
| Bunmi Farinu | Project Manager, data and evaluation |

## Licence and acknowledgements

Code: Apache-2.0 (`LICENSE`). Docs and the team's datasets: CC BY 4.0. Third-party material and attributions: `NOTICE`. Each dependency, model and dataset with its licence: `docs/THIRD_PARTY_LICENCES.md`.

Built for the #AI4Elections Hackathon 2026, organised by Rise Networks. The starter data and document templates are the organisers' (CC BY 4.0). Participation by any institution implies no endorsement.

## AI-assistance disclosure

The hackathon's code of conduct asks teams to say which parts AI tools wrote and how the team verified them. `docs/AI_ASSISTANCE_LOG.md` holds one entry per task, written at the time. In short:

**Tools.** Claude (Fable 5.2) in the Claude app for planning, first drafts of the documents and the screen designs (Claude Design). Claude Code (Fable 5.2 to 14 Dec, Opus 5.5 and 5.6 since 18 Dec) for the code, with Claude Sonnet subagents for a few well-specified pieces. ElevenLabs for the two synthetic voices of the demo video. No other AI tool. The models the product itself runs (speech, translation) are listed in `docs/MODEL_CARD.md` and are a separate matter.

**What the tools wrote.** Nearly all of the code and most of the first drafts of the documents:

| Area | AI-written | Human part |
| --- | --- | --- |
| Scope, users, track, stack, name, red lines | Drafted the documents that record them | Tofa and Bunmi made each decision |
| Design (13 screens, tokens) | Drew them on the Claude Design canvas from Tofa's brief | Brief and choices |
| Observer app, dashboard, API, database migrations, trust layer | Wrote the code and the tests | Tofa gave the go-ahead for each trust-layer plan and format change, and ran the iPhone checks recorded in `docs/IOS_NOTES.md` |
| Speech bake-off, model service, evaluation harness | Wrote the runners, ran them, wrote up the results | Tofa approved the larger model download and set the rule "nothing that could disqualify the team" for licence calls |
| Synthetic data (paraphrases, dev set, harness sets) | Wrote all of it | None. Native-speaker review of the Pidgin lines: Not run. The team had no participants and recruits none before submission. |
| Test set | Drafted or reconciled the reference transcripts and translations and wrote the labels. Native-speaker check and second labeller: Not run. The team had no participants and recruits none before submission. | The team collected the volunteers' recordings and asked for their agreement, which each speaker gave verbally. No written record exists |
| Usability sessions | Templates and the harness | Not run. The team had no participants and recruits none before submission. |
| Problem statement, methodology, datasheet, safety statement, demo script | Drafted each from the team's notes and decisions, with sources | Tofa and Bunmi set what each records; Tofa approved the final text |
| Docker setup, licence audit, security pass, this README | Wrote and ran them | Tofa's review is open |

**How it was verified.** Each task ended with the tool running the tests, lint and type checks and recording the commands and results in the log, beside a list of checks for Tofa to do by hand. Security requirements carry a named test or a recorded manual check each (`docs/SECURITY.md`, section 14). Evaluation numbers are generated from result files, and the run fails on a hand-typed number.

**What is not verified yet.** On 24 Dec 2026 every row of the security proof table and every entry in the log except the demo video's still reads "PENDING": Tofa has not signed off the diffs or the hand checks. What a person has done: the iPhone experiments noted above, the review of the demo video (14 Dec), and the sign-in to the hosted dashboard (22 Dec). Until those sign-offs are filled in, treat the code as AI-written and machine-tested, and not reviewed by a person.
