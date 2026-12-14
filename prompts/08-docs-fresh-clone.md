# Prompt 08: Documents, security pass and fresh-clone test

**When:** Thu 10 to Fri 11 Dec 2026. **Branch:** `feat/08-docs-fresh-clone`.
**Done when:** a person outside the team runs the app from the README alone, and each technical document is complete.

**Revise before running.** Check the organisers' repo and Slack for new submission guidelines, a confirmed deadline time and IP terms. Confirm the final app name with Tofa and Bunmi (due Thu 10 Dec).

## Goal

Package the prototype so a judge can run it, read it and trust it. Tofa owns the technical documents here. Bunmi owns the problem statement, safety statement, datasheet, methodology and demo script; help her with facts and leave her prose alone unless she asks.

## Read first

Each file under `docs/`, the organisers' templates in their repo (`docs/05_templates`), `docs/AI_ASSISTANCE_LOG.md`.

## Design and security

- Design: take screenshots of the built apps for the README and compare them with `design/screens/png`. List each visible difference for Tofa.
- Security: audit each requirement in `docs/SECURITY.md` (S1 to S11). Each row of the proof table in section 14 holds a test name or a manual check, or a reason and a matching line in `docs/SAFETY_AND_LIMITATIONS.md`.

## Step 1: full Docker Compose

`docker compose up` starts the database, API, AI service and both front ends (static builds behind a small web server with the headers from step 3). A CPU profile works with no GPU. A seed command creates demo data: an admin, a few invites, a handful of reports. First run prints the URLs and the next step.

## Step 2: README

Follow the organisers' `README_TEMPLATE.md` section by section: value proposition, track and team, problem, does and does not, demo, quick start, data, how it works, results, safety and limitations, accessibility and languages, team, licence and acknowledgements. Quick start commands must be the ones the fresh-clone test ran. Results come from `eval/results`.

## Step 3: security pass

- `npm audit` and `pip-audit`: fix or justify each high or critical finding.
- A secrets scan over the full git history (`gitleaks` or similar). A found secret means rotation plus a history rewrite, and Tofa decides how.
- Headers on both front ends: a strict Content Security Policy, `Referrer-Policy: no-referrer`, `Permissions-Policy` that allows the microphone on the observer app and denies geolocation and camera.
- Rate limits on login, enrolment and report upload. Body size caps.
- Review each route for its auth check with a table: route, who may call it, test that proves it.
- Confirm that logs carry no IP address, report text or audio path.
- Confirm the AI service has no published port.
- Complete the STRIDE table in `docs/ARCHITECTURE.md` with what the pass found, residual risks included.

## Step 4: licence audit

Generate a list of each dependency, model and dataset with its licence. Fail the check on a non-permissive or missing licence. Update `NOTICE` with required attributions: the organisers' starter data and templates (CC BY 4.0), each speech corpus, each model.

## Step 5: technical documents

- `docs/ARCHITECTURE.md`: final diagram, components, data flow, models as shipped, deployment, decisions log.
- `docs/MODEL_CARD.md`: each section of the template, with the evaluation table from `eval/results`.
- `docs/API_REFERENCE.md`: each endpoint with request, response, status codes and privacy notes.
- `docs/EVALUATION_REPORT.md`: sections 1, 2, 9 and 10 in prose around the generated tables.
- **AI-assistance disclosure:** a README section built from `docs/AI_ASSISTANCE_LOG.md`. Name the tools, the parts they wrote, and how Tofa verified them. List any entry still marked PENDING and tell Tofa.

## Step 6: fresh-clone test

1. Clone the repo into a new folder (and, if Tofa can arrange it, onto a second machine).
2. Follow the README quick start and nothing else.
3. Record each command, each wait and each stumble in `docs/fresh-clone-test.md`.
4. Fix the README or the setup for each stumble and repeat until a clean pass.

Then Tofa hands the README to a person outside the team and watches without helping.

## Step 7: hosted demo on Azure (required since 10 Dec 2026)

The organisers now ask for a deployment URL on the hackathon's own Microsoft Azure, reached through an invitation link (`docs/ORGANISER_UPDATES.md`). Confirm with Tofa that the invitation has arrived and which services it allows. Propose the smallest deployment that serves HTTPS: the cost, the services and the teardown plan. Wait for Tofa's go-ahead before creating any cloud resource. Synthetic data only.

## Out of scope

New features. Rewrites of Bunmi's documents. The video.

## Acceptance checks

1. Fresh clone to running app with the README alone, on the CPU profile.
2. Both demo moments still pass on the composed stack.
3. `npm test`, `pytest`, lint and type checks pass.
4. The licence audit and the secrets scan pass.
5. Each document from the submission table in `docs/SPRINT_PLAN.md` exists with no placeholder text. A script greps for `TODO`, `<placeholder>` template markers and "Status: outline".
6. Each number in the README matches `eval/results`.

## Stop and ask

- Any cloud resource, paid or free.
- A secret in git history.
- A document claim that no test or result supports.

## Finish

Log entry. Hand Tofa a short list of items that still need a human decision before Saturday.
