# Prompt 06: Coordinator workflow

**When:** Sat 5 to Sun 6 Dec 2026. **Branch:** `feat/06-coordinator-workflow`.
**Done when:** a coordinator works the queue end to end, the observer sees the outcome on the phone, and a reviewed export downloads. **Feature freeze follows on Sun 6 Dec.**

**Revise before running.** Confirm the category list with Bunmi (she may have added up to three), and read her notes on the dashboard layout.

## Goal

Turn the report list into a working review desk: a ranked queue, four review actions, corroboration by rule, status back to the observer, audio deletion, name masking and export.

## Read first

`CLAUDE.md`, `docs/ARCHITECTURE.md` (sections 3, 5 and 6), `docs/RED_LINES.md`, `packages/shared/data/categories.json`.

## Design and security

- Design: `dashboard-02-queue`, `dashboard-03-review` and `dashboard-06-review-phone` in full, the status chips in `observer-05-my-reports`, and the dialogs listed in `design/DESIGN.md`, section 7 (reject, merge, export, revoke).
- Security: `docs/SECURITY.md` S3.9, S3.10, S5.4, S5.5, S5.7.

## Step 1: ranked queue

Unreviewed reports first, ordered by a score the coordinator can read. Start with: suggested severity, then low confidence or abstention, then corroboration count, then age. Show the reason for each report's rank ("Severity 4, 2 linked reports"). Filters: state, LGA, category, status, language. Keep the ranking rule in one documented function, since `docs/MODEL_CARD.md` must describe it.

## Step 2: review screen

One report at a time: the audio player beside the original transcript, the English translation, the AI suggestion with confidence and reason, the polling unit, captured and received times, linked reports, the signature and tamper status.

Four actions, each a row in the append-only `reviews` table and an entry in the audit log, in one transaction:

| Action | Effect |
| --- | --- |
| Confirm | Accepts the suggested category and severity |
| Correct | Sets a different category or severity, or fixes the translation. Stores both the AI value and the human value. |
| Merge | Links the report to another as the same incident. Both stay. |
| Reject | Requires a reason from a short list plus free text. The report stays, marked rejected. |

No delete button, no delete endpoint. A later review can supersede an earlier one; history stays visible. Keyboard shortcuts for each action, since coordinators work fast.

## Step 3: corroboration by rule

Link reports that share a polling unit and a category inside a time window (config, start at 60 minutes). Recompute when a review changes a category. Show "2 other reports from this unit in the last hour" on the review screen. The link is a hint for the coordinator: the software merges nothing by itself and treats agreement between reports as a signal to look. Agreement proves nothing by itself.

Stretch, only if the freeze is safe: similarity by meaning with pgvector embeddings of the English text.

## Step 4: status for the observer

`GET /v1/reports/status`, authenticated by a signed request from the device, returns the status of that device's reports: received, in review, confirmed, corrected, merged, rejected with the reason category. "My reports" in the observer app shows it after each sync. An observer reads the status of that phone's own reports and no others.

## Step 5: audio deletion

After a review, the audio file goes once the retention window passes (config, default 24 hours; 0 for the demo). The deletion writes an `audio.deleted` audit entry with the audio hash. The dashboard then shows "Audio deleted after review" in place of the player. A scheduled job does the work, and a test proves the file leaves the disk.

## Step 6: name masking

- A masking function replaces personal names in transcript and translation with `[name]`. Start simple and measurable: a named-entity model or tagger for English text, plus a title-and-name pattern list (Alhaji, Chief, Mr, Mrs, Dr, Hon, Mallam, Oga). Record recall on Bunmi's test set in prompt 07.
- Exports use masked text by default.
- The coordinator sees unmasked text on the review screen, since the review needs it.
- An unmasked export needs the admin role and writes an audit entry.
- State the limit: masking misses names, and the tool publishes nothing by itself.

## Step 7: export

CSV and JSON of reviewed reports: report id, polling unit, state, LGA, captured and received times, language, masked English text, final category and severity, review status, corroboration count, payload hash, audit sequence number. No device id, no reviewer name. Each export writes an audit entry and includes the latest checkpoint, so a reader can check the hashes.

## Step 8: accessibility pass

Run axe on both front ends and fix each serious finding. Keyboard-only walk through the review flow. Screen-reader labels on the record button and the review actions. Check the observer app at 320 px.

## Out of scope

Public dashboards, maps, charts, notifications, user management beyond the two roles, spoken prompts (stretch).

## Acceptance checks

1. Tests pass, including: each review action writes one review row and one audit entry; no route deletes a report; the corroboration rule at the window edge; the status endpoint refuses another device's report; audio deletion; the export schema contains no identity field.
2. Walkthrough with five seeded reports: confirm one, correct one, merge two, reject one. The phone shows each outcome.
3. The tamper check from prompt 05 still passes after the walkthrough.
4. A masked export of a report that names a fictional person shows `[name]`.
5. axe reports no serious or critical issue on either front end.

## Stop and ask

- Any automatic action on a report without a coordinator's decision.
- Any export field that could point to an observer.
- Work that would run past the freeze: bring Tofa the cut list from `docs/SPRINT_PLAN.md`.

## Finish

Log entry. Update `docs/API_REFERENCE.md` and section 5 of `docs/ARCHITECTURE.md`. Tag the commit `feature-freeze`.
