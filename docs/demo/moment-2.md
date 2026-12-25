# Demo moment 2: an edited report is flagged, and the receipt proves the original

The second of the two moments the build must pass (`docs/SPRINT_PLAN.md`). Someone edits a stored report in the database. The dashboard flags it. The observer's receipt still proves what the observer sent.

Rehearsed twice on 2 Dec 2026 on the development laptop, with a desktop browser at phone width standing in for the phone. Section 9 holds the results. A run on a real phone is still to do.

Synthetic data only. The commands run in PowerShell and in bash.

## 1. Before you start

One-off set-up, in the repo folder:

```
docker compose up -d db
npm run db:migrate
npm run db:seed
npm run key:generate
npm run coordinator:create -- admin-01
npm run dev
```

- `.env` needs `API_DATABASE_URL` (see `.env.example`). Without it the API runs as the database owner, and step 6 proves less.
- `npm run key:generate` writes the server signing key once. It refuses to replace a key.
- On a database that held reports before prompt 05, run `npm run audit:backfill` once after the migration.
- The model service is not needed for this moment. Set `AI_WORKER=false` to keep the log quiet.
- Open the dashboard (`http://localhost:5174`), sign in as the admin, and open **Integrity**.
- Open a database prompt in a second terminal. Use your own database name if it differs:

```
docker compose exec db psql -U plainsight -d plainsight
```

## 2. File a report from the phone and show its receipt

1. On the phone, file a typed report for a polling unit, for example `SIM-00317`: "Voting materials arrived two hours late."
2. Open **My reports**. The report reads "Received, in review". Tap **Receipt**.
3. Say what is on screen: "Received and logged", the time, the log entry number, a fingerprint, a QR code.
4. The banner reads "Signature valid. The next public checkpoint will cover it." That is the honest state for a report filed a moment ago.
5. On the dashboard, on the Integrity page, press **Sign a checkpoint now** (admin). In a real deployment the server does this every 15 minutes.
6. On the phone, tap **Check this receipt again**. The banner reads "Signature valid. Matches the public checkpoint from 09:23."
7. Tap **Show full details**, then **Copy the receipt**. Keep it for step 5.

## 3. Edit the report in the database

In the database prompt, find the report and change its polling unit:

```sql
SELECT report_id, pu_id FROM reports ORDER BY received_at DESC LIMIT 1;
UPDATE reports SET pu_id = 'SIM-00388' WHERE report_id = '<the report id>';
```

Say: "I am the database owner. Nothing stops me. The question is whether anyone can tell."

A second variant edits the words instead:

```sql
UPDATE reports SET text = 'Nothing to report.' WHERE report_id = '<the report id>';
```

## 4. Run the tamper check from the dashboard

1. On the Integrity page, press **Run check now**.
2. The amber banner reads "1 stored report differs from its signed original".
3. **Test 1: audit chain** shows "Passed". **Test 2: stored reports** shows "1 failed".
4. **What changed** shows the signed original (`SIM-00317`, log entry number) beside what the database holds now (`SIM-00388`). For edited text it shows two fingerprints and never the words.
5. The sidebar shows "1 alert". **Recent log entries** shows "Tamper check failed": the log records that the check failed.

Say: "The check says which record differs and how. It does not say who did it. A person decides what it means."

The same check from a terminal:

```
npm run tamper:check
```

## 5. Verify the receipt

On the phone, tap **Check this receipt again**. It still reads "Signature valid. Matches the public checkpoint from …". The receipt matches the audit entry and the original hash, because the log and the receipt hold what the observer signed, not what the table holds now.

For a second witness, check the same receipt with no phone and no sign-in:

- Paste the copied receipt into `http://localhost:5173/verify` (or scan the QR code with any phone camera), or
- save it as `receipt.json` and run:

```
npm run receipt:verify -- receipt.json
```

Expected last line: `VERIFIED.` The lines above it name the log entry and the checkpoint.

## 6. Restore the row and show the check pass

```sql
UPDATE reports SET pu_id = 'SIM-00317' WHERE report_id = '<the report id>';
```

Press **Run check now**. The banner turns green: "Log intact." The "Tamper check failed" entry stays in the log for good.

## 7. Also try: edit the audit log itself

As the API's own role, the database refuses. Connect with the user and password from `API_DATABASE_URL`:

```
docker compose exec db psql -U <api role> -d plainsight -c "UPDATE audit_log SET subject_id = 'x' WHERE seq = 2"
```

Expected: `ERROR: permission denied for table audit_log`.

As the owner, a trigger refuses too:

```sql
UPDATE audit_log SET subject_id = 'x' WHERE seq = 2;
-- ERROR: audit_log is append-only: UPDATE refused
```

An owner can switch the trigger off. Then test 1 catches the edit:

```sql
BEGIN;
ALTER TABLE audit_log DISABLE TRIGGER audit_log_no_update_or_delete;
UPDATE audit_log SET created_at = created_at - interval '1 hour' WHERE seq = 2;
ALTER TABLE audit_log ENABLE TRIGGER audit_log_no_update_or_delete;
COMMIT;
```

Press **Run check now**: "The audit log is broken at entry #2". The receipt from step 5 still passes: its check covers the log from the receipt's own entry to the checkpoint, and entry 2 lies before that. Edit the receipt's own entry the same way, and its check fails. Put the row back with `+ interval '1 hour'` in the same block, and the check passes again.

## 8. What this moment does not show

- The check detects an edit. It does not prevent one.
- An owner who rewrites the whole log and recomputes each hash passes test 1. A checkpoint or a receipt held outside the server is what catches that: a phone that kept an earlier checkpoint shows a warning, and `npm run checkpoint:export` writes the latest checkpoint to a file the team can publish.
- Before the first checkpoint leaves the server, such a rewrite goes unseen.

## 9. Rehearsal record

| Date | Run | Where | Result |
| --- | --- | --- | --- |
| 2 Dec 2026 | 1 | Development laptop. Desktop browser at 375 px wide as the phone, dashboard at 1280 px. Edit: `pu_id` from `SIM-00317` to `SIM-00388`. | Passed. Receipt: "Signature valid", then "Matches the public checkpoint" after a checkpoint. Dashboard: "1 stored report differs", Test 1 passed, Test 2 "1 failed", `SIM-00317` beside `SIM-00388`. Receipt verified on the phone screen, on `/verify` and with `receipt:verify` after the edit. Check passed after the restore. API role refused on `audit_log`; owner refused by the trigger; with the trigger off, test 1 failed at entry 2 and passed after the restore. |
| 2 Dec 2026 | 2 | Same set-up, a second report. Edit: the report text. | Passed. Receipt: "Signature valid", then "Matches the public checkpoint" after the admin pressed "Sign a checkpoint now". Dashboard: "1 stored report differs", Test 2 "1 failed", two text fingerprints and no report text. Receipt verified on the phone screen and with `receipt:verify` after the edit. "Log intact" after the restore. |
