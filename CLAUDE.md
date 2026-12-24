# Plain Sight

Voice-first incident reporting for accredited Nigerian election observers. An observer speaks or types a report in Hausa, Yorùbá, Igbo, Pidgin or English. The system transcribes, translates, categorises, signs and logs it. A human coordinator reviews each report before anyone acts on it.

Hackathon prototype for #AI4Elections 2026 (Rise Networks), Track 5: Election Observation and Citizen Accountability. Team Farinu: Tofa (team lead, builds with you) and Bunmi (project manager; data, tests and docs).

"Plain Sight" is the working name. Keep the display name in one constant (`APP_NAME` in `packages/shared`) so a rename costs one edit.

## Dates

- Sprint: Sat 28 Nov to Sun 13 Dec 2026. The last build session was Thu 24 Dec 2026.
- Feature freeze: Sun 6 Dec. After it: fix bugs, measure, document.
- Submit: by Fri 8 Jan 2027 (organisers' email, 18 Dec; it replaces Mon 14 Dec 2026). No time of day published by 24 Dec: submit well before the day ends.
- Judging: preliminary 11 to 15 Jan 2027, live 18 to 19 Jan. Grand Finale: Wed 27 Jan 2027.
- `docs/ORGANISER_UPDATES.md` holds what the organisers said on Slack, which you cannot read. Read it at the start of a session. Where it and the organisers' repo disagree, it wins.
- `docs/SPRINT_PLAN.md` holds the milestones, now history, and a short table of what is left. At the start of a session, compare today's date with the dates above and tell Tofa if the work runs behind.

## Where things stand (Thu 24 Dec 2026)

Compare the date above with today before you rely on it.

- **Build closed.** Prompt 13 (branch `chore/13-close-out`) was the last build session before the submission. Add no feature. Fix a fault only when Tofa asks.
- **No more volunteers** (Tofa, 24 Dec). Usability sessions, native-speaker review, a second labeller and more clips are final: "Not run. The team had no participants and recruits none before submission." Do not list them as open or propose them. `docs/SAFETY_AND_LIMITATIONS.md`, section 5, holds them as what a pilot would need.
- **Unpublished on 24 Dec:** the submission link, the time of day and whether a video is needed. No mentor assigned. `docs/ORGANISER_UPDATES.md` has the detail.
- **Code:** GitHub `main` equals `release/submission` at a9e56d3 (pushed 22 Dec). `chore/13-close-out` sits on top of it with `chore/11-azure-deploy-live` and `chore/12-speech-lift` merged in, and waits for Tofa's review, merge and push. The tag `v1.0.0-submission` marks the state of 14 Dec (9ca78fa). The repo was still private at the last check.
- **The submission needs two URLs:** a deployment URL on the hackathon's Azure and the repository URL (Slack, 10 Dec).
- **Hosted demo: live since 22 Dec** on one `Standard_D4as_v7` in `rg-ai4elections-team-Farinu` (South Africa North), CPU models only: https://plainsight-dashboard.southafricanorth.cloudapp.azure.com and https://plainsight-observer.southafricanorth.cloudapp.azure.com. Leave it untouched until the Grand Finale ends, then follow "Teardown" in `deploy/azure/README.md`. Propose and wait for Tofa's go-ahead before you create, change or delete a cloud resource.
- **Speech:** the CTC models stay. Omnilingual ASR LLM 1B v2 was measured on 22 Dec and is not shipped: it needs a GPU, and the hosted demo has none (`docs/MODEL_CARD.md`).
- **Test set:** seven rows in `data/testset/manifest.csv`, and no more come. Each has `consent_public = no`, so no recording goes into the repo, a video or a third-party service.
- **Still open, all Tofa's:** the sign-offs in `docs/AI_ASSISTANCE_LOG.md`, the "Checked by" cells of `docs/SECURITY.md`, section 14, the four compliance boxes in `docs/SAFETY_AND_LIMITATIONS.md`, the flip to public, and the submission itself.

## Hard rules

A breach can disqualify the team regardless of score. `docs/RED_LINES.md` has the full list with sources. Short form:

1. Synthetic, public or authorised data only. No voter registers, biometrics, personal voter records or scraped personal data. Polling units come from the organisers' fictional `SIM-#####` set.
2. No contact with INEC systems or any live electoral system. No scraping, probing or test calls.
3. Nonpartisan. No persuasion, targeting or content that favours a party or candidate. Test data uses fictional parties.
4. Humans decide. The AI suggests a transcript, a translation, a category and a severity. A coordinator confirms, corrects, merges or rejects. The system declares no results, rules on no fraud and sanctions no one.
5. No reporter identity. Store no observer name, phone number, email, GPS position or IP address. A device key and a single-use invite are the only link to a person.
6. No published accusations against named individuals. Exports mask personal names by default.
7. No delete button for reports. Coordinators reject with a reason, and the audit log keeps the trace.
8. English for all documents, comments and commit messages.

Stop and ask Tofa when a task comes near one of these.

## Stack

| Part | Choice |
| --- | --- |
| `apps/observer` | React, Vite, TypeScript. Installable PWA, offline-first, mobile-first. |
| `apps/dashboard` | React, Vite, TypeScript. Coordinator dashboard, desktop-first. |
| `apps/api` | Node, Express, TypeScript. `pg` with SQL migrations. zod at each boundary. |
| `services/ai` | Python, FastAPI. Speech, translation, categorisation. Internal network only. |
| `packages/shared` | Types, zod schemas, canonical JSON, category and language lists. |
| Database | PostgreSQL 17 with pgvector. Postgres also runs the job queue (`FOR UPDATE SKIP LOCKED`). |
| Crypto | ECDSA P-256 with SHA-256, through Web Crypto in the browser and `node:crypto` on the server. RFC 8785 canonical JSON. |
| Run | npm workspaces. Docker Compose for the full stack. |

Outside the stack unless Tofa agrees: Next.js, an ORM, Redis, any paid service, any model or dataset under a non-commercial licence.

## Repo map

```
apps/observer     observer PWA
apps/dashboard    coordinator dashboard
apps/api          REST API, job worker, signing, audit log
services/ai       model service (FastAPI)
packages/shared   shared types, schemas, lists
db/migrations     SQL migrations, numbered
data/starter      organisers' synthetic data (CC BY 4.0), read-only
data/testset      our multilingual test set (Bunmi owns it), held out from training
design            UI references: DESIGN.md, tokens.css, 13 screens (HTML and PNG), fonts
eval              bake-off and evaluation harness, results
deploy/web        web container: both static builds behind nginx
deploy/azure      hosted demo: one Azure machine, HTTPS through Caddy, deploy script
scripts           licence audit, documents check, model service launcher
docs              architecture, rules, submission documents, logs
prompts           one task prompt per milestone
```

## How to work here

1. Tofa names a prompt file from `prompts/`. Read it, then `docs/ARCHITECTURE.md`, `docs/RED_LINES.md` and the sections of `docs/SECURITY.md` the prompt lists, before you write code. For any UI work, read `design/DESIGN.md` and open the screens the prompt names.
2. For work on the trust layer (signing, audit log, receipts, auth), write a short plan and wait for Tofa's go-ahead.
3. Build in thin vertical slices. Run the tests and the prompt's acceptance checks yourself. Report a check as passed only after you ran it and saw it pass. Paste the command and the result.
4. Work on a branch named after the prompt (`feat/01-walking-skeleton`). Commit small, with imperative messages. Tofa reviews the diff and merges. Do not push, force-push or rewrite history.
5. Finish each task with an entry in `docs/AI_ASSISTANCE_LOG.md`: the parts you wrote, the checks you ran, and the checks Tofa must do by hand. The competition requires this disclosure.
6. A design change goes into `docs/ARCHITECTURE.md` (section 9, decisions log) in the same commit.

Ask Tofa before you:

- change the signed payload, the receipt, the audit entry format or the hashing rules;
- add an external service, a paid API or a dependency with a non-permissive licence;
- build a feature on the Out list in `docs/SPRINT_PLAN.md`;
- drop a table, delete data or edit a migration that already ran.

## Conventions

- TypeScript strict mode, no `any`. Python with type hints, `ruff`, `pytest`.
- API under `/v1`. JSON, UTF-8. Timestamps in ISO 8601 UTC. Errors as `{"error": {"code": "...", "message": "..."}}`. `GET /v1/health` returns `{"status":"ok","version":"x.y.z"}`. These match the organisers' API template.
- Validate each request body with a zod schema from `packages/shared`.
- Category ids, the severity scale and language codes come from `packages/shared/data/*.json`. TypeScript and Python both read those files. Hard-code no category list elsewhere.
- Language codes: `ha`, `yo`, `ig`, `pcm`, `en`.
- Observer UI strings live in a message catalogue. English first. A Hausa, Yorùbá, Igbo or Pidgin string counts as unreviewed until a native speaker signs it off; mark it so.
- Each AI output stores the model id and version that produced it, next to a confidence score.
- Dependencies: permissive licences only (MIT, Apache-2.0, BSD, ISC). Pin exact versions. Record each model and dataset licence in `docs/MODEL_CARD.md` or `docs/DATASHEET.md`.
- Secrets live in `.env` (gitignored). Commit no key, token or password, in code or in tests.
- Logs carry no IP address, no report text and no audio path.
- Accessibility target: WCAG 2.2 AA. Tap targets of 44 px or more, visible focus, labels on each control, a layout that works at 320 px wide.
- Observer app budget: first load under 200 KB of JavaScript, gzipped. Observers work on 2G and 3G.

## Design

`design/` holds the look and behaviour of both apps: Nigerian green-white-green, calm, one job per screen, equally good on a phone and a desktop.

- Build from `design/tokens.css`. Hard-code no colour, font or radius elsewhere.
- Match the screen a prompt names at 390 px wide and at 1280 px or wider. `design/screens/png` shows the target; `design/screens/*.html` holds the markup and values.
- The phone screens use a fixed frame for reference. Build fluid layouts (`design/DESIGN.md`, section 6).
- Fonts load from `design/fonts`. No request leaves for a third-party origin.
- Build the extra states listed in `design/DESIGN.md`, section 7, in the same style.
- A design change starts on the Claude Design canvas with Tofa or Bunmi. Propose it; do not improvise a new look.

## Security

`docs/SECURITY.md` lists testable requirements (S1 to S11). Each prompt names the ones it must meet.

- A requirement counts as met when a test or a recorded manual check proves it. Add the proof to the table in `docs/SECURITY.md`, section 14.
- Write the security test beside the feature, in the same commit.
- A requirement you cannot meet stops the task. Tell Tofa; do not weaken it quietly.

## Dev machine

Windows 11, 32 GB RAM, NVIDIA RTX 5070, Docker Desktop, Git over SSH. Write npm scripts that run in PowerShell and in bash. Add no bash-only script. Files use LF line endings (`.gitattributes` enforces it).

Tofa's test phone is an iPhone. Phone testing needs a secure context: microphone capture, Web Crypto and service workers fail on `http://192.168.x.x`. Reach the dev server from the iPhone through an HTTPS tunnel. `adb reverse` serves a borrowed Android phone. `docs/IOS_NOTES.md` lists how Safari differs (recording format, no background upload, storage and the device key) and what the build does about it. Read it before any observer-app work.

## Commands

Keep this list current. Each one runs from the repo root, in PowerShell and in bash.

```
npm ci                      # install from the lockfile
docker compose up -d db     # PostgreSQL with pgvector (host port from POSTGRES_PORT)
npm run db:migrate          # apply db/migrations in order
npm run db:seed             # load the 900 synthetic polling units
npm run demo:seed           # demo admin, seven synthetic reports, three invites (API running; prints a password once)
npm run coordinator:create -- admin-01   # first admin, or a password reset; asks for the password
npm run key:generate        # create the server signing key, once (var/keys, gitignored)
npm run dev                 # API (4000), observer app (5173) and dashboard (5174)
npm run audit:backfill      # once, on a database that predates the audit log
npm run tamper:check        # recompute the chain and check each stored report
npm run checkpoint:export   # write the latest signed checkpoint to a file
npm run receipt:verify -- receipt.json   # check a receipt against a running API
npm run stt:bench            # WER, CER and time per transcription provider on eval/stt-bench/clips (model service running)
npm run dev:ai              # model service on 127.0.0.1:8000 (GPU; about 45 s to load, 7.4 GB of VRAM)
npm test                    # unit and integration tests; uses the plainsight_test database
npm run lint                # ESLint, then Prettier in check mode
npm run format              # Prettier in write mode
npm run typecheck
npm run build               # production builds of both front ends
npm run licence:audit       # each dependency, model and dataset against the permissive list; writes docs/THIRD_PARTY_LICENCES.md
npm run docs:check          # submission documents: missing files and placeholder text
npm run azure -- check      # the hosted demo on the hackathon's Azure: check, create, ship, status (deploy/azure/README.md)
docker compose up --build   # the whole stack in containers, CPU models, demo data (README, quick start A)
eval/.venv/Scripts/python scripts/licence_audit_python.py   # after a change to a requirements file, before licence:audit
npx vitest run --project api        # one project: shared, api, observer or dashboard
npm run dev -w @plainsight/observer # one workspace on its own
npm run build -w @plainsight/observer   # app, then service worker (two Vite steps)
npm run preview -w @plainsight/observer # serve that build on 5173; the service worker runs only here
eval/.venv/Scripts/python eval/bakeoff/run.py --report-only   # rebuild eval/bakeoff/RESULTS.md from stored results
eval/.venv/Scripts/python eval/bakeoff/run.py                 # full speech bake-off (GPU; downloads models on first run)
eval/.venv/Scripts/python -m pytest eval/bakeoff/tests services/ai/tests
eval/.venv/Scripts/python -m ruff check services/ai eval      # lint only; do not run ruff format on the repo
eval/.venv/Scripts/python eval/triage/run.py --report-only     # rebuild eval/triage/RESULTS.md (drop the flag to rerun; GPU)
eval/.venv/Scripts/python eval/translation/run.py --report-only
eval/.venv/Scripts/python eval/pipeline/run.py                 # one clip per language through the API (API and model service running)
eval/.venv/Scripts/python eval/run_all.py                     # evaluation harness: results, failures, docs/EVALUATION_REPORT.md and the number check
eval/.venv/Scripts/python eval/run_all.py --live              # plus latency and the design audit (database, API, model service, var/evaltools)
eval/.venv/Scripts/python -m pytest eval/tests                # the harness's own tests
```

Notes:

- The model service must run its models on its main thread: on Python 3.15 for Windows a model called from a worker thread crashes the process. Keep `POST /v1/process` an `async def`.
- A full `docker compose up` uses the project name `plainsight`, the same as the development database. On Tofa's laptop test it under another name and other ports: `docker compose -p psfresh up`, with `POSTGRES_PORT`, `OBSERVER_PORT` and `DASHBOARD_PORT` set in `.env`.
- The web container's `nginx.conf` is rendered at build time by `deploy/web/render-nginx.mjs` from `packages/shared/src/headers.ts`. Change headers there, never in a hand-written nginx file.
- With no model service running, set `AI_WORKER=false` in `.env`, or reports end as "The AI check failed".
- Reports need an enrolled device: sign in to the dashboard as an admin, create an invite and open its link in the observer app. API tests enrol a throwaway key by themselves (`apps/api/test/helpers.ts`).
- `eval/pipeline/run.py` enrols its own device and signs each report (since prompt 07). It creates the admin `eval-07` with a fresh random password each run: point it at a rehearsal database only.
- The design audit's browser tools live in `var/evaltools` (gitignored): `npm install --prefix var/evaltools --save-exact playwright-core@1.65.2 axe-core@4.14.1 lighthouse@13.6.0`. axe-core is MPL-2.0 and never enters `package.json`.
- The API tests need `ffmpeg` and `ffprobe` on the PATH. They generate synthetic clips; no recording sits in git.
- Tofa's machine runs its own PostgreSQL on 5432, so `.env` sets `POSTGRES_PORT=5433`.
- Both front ends run without the React plugin and without inline `style` attributes, so the Content Security Policy stays strict. Add neither.
- npm blocks dependency install scripts by default. Leave them blocked.
- The Python environment lives in `eval/.venv` (Python 3.15, PyTorch with CUDA). `eval/bakeoff/README.md` has the setup. On Linux or macOS the interpreter is `eval/.venv/bin/python`.
- No sentence from a public speech corpus enters git: the Pidgin corpus names real politicians and parties. Results hold counts; the text stays in `~/.cache/plainsight-bakeoff`.

## Writing style for docs

Plain British English, the spelling the organisers use (licence, organisers, categorise). Short sentences, active voice, concrete nouns. No em dashes. No filler. State a limit plainly where one exists: the organisers' template says honest limits score better than hidden ones.
