# Trial scenarios: try the app before the video

For Tofa, Mon 14 Dec 2026. Written by the Claude app from the README, `docs/DEMO_SCRIPT.md` and `docs/demo/moment-2.md`. Nobody ran these steps on 14 Dec, so each "expect" line is what the documents promise. Where the app does something else, write it down: that is a bug or a wrong document, and both matter today.

Budget: 45 minutes. Stop at scenario 6 if time runs short.

## Rules for the audio

- The seven test-set recordings carry `consent_public = no`. Play them on this laptop only. They go into no video, no repository and no outside service (no upload to a text-to-speech or voice tool).
- Synthetic voices are fine for a trial and for the video. Make them from the `reference_transcript` column of `data/testset/manifest.csv`, so the words come from real speakers and not from a model's guess at the language. Leave out `ig-002`.
- A synthetic voice is cleaner than a person at a polling unit. A good transcript from one proves the flow works. It is no accuracy result, and no number from it enters `docs/EVALUATION_REPORT.md`.
- In the video, label the clip on screen: "Synthetic voice".

## Set-up (development setup, GPU models)

```
docker compose up -d db
npm run dev            # terminal 1: API 4000, observer 5173, dashboard 5174
npm run dev:ai         # terminal 2: about 45 s to load
npm run demo:seed      # terminal 3: prints the admin password and three invite links, once
```

Use Chrome or Edge. Dashboard in one window, observer app in a second window at phone width. To feed audio, play the clip from your phone's speaker next to the laptop microphone.

## 1. Typed report, start to finish (3 min)

1. Dashboard: sign in as `demo-admin`. Expect seven synthetic reports in the queue.
2. Observer window: open the first invite link. Pick a polling unit, for example `SIM-00317`.
3. Type: "Voting materials arrived two hours late." Send.
4. Expect: the report in the dashboard queue within about a second, with a category and a severity.
5. Observer: "My reports" reads "Received, in review". Open the receipt.

## 2. Hausa voice report, real recording (5 min)

Hausa is the strongest of the three languages in the benchmark (word error rate 52.7% on the team's clips).

1. Play `data/testset/audio/ha-001.mp4` into the microphone while the observer app records. Send.
2. Expect: transcript, English translation, category and severity on the dashboard in 5 to 8 seconds.
3. Open the report on the review desk. Play the audio beside the transcript. Compare the translation with `reference_translation_en` in the manifest.
4. Note one thing the model got wrong. The video's "stated limit" beat needs a true example.

## 3. The same words in a synthetic voice (5 min)

1. Paste the `reference_transcript` of `ha-001` into the text-to-speech tool. Pick a Hausa voice. Play it into the microphone.
2. Compare with scenario 2: is the transcript cleaner? Expect yes. That gap is the reason synthetic clips stay out of the evaluation.

## 4. Yorùbá and Igbo: the honest weak spot (5 min)

1. Record `yo-001` (code-switched) and `ig-003`.
2. Expect: a rough transcript. The translation may read "untranslated": since 6 Dec the system withholds a translation it cannot trust.
3. On the review desk, correct the category by hand and confirm. This is the "humans decide" beat.

## 5. Offline, then back online (8 min). Demo moment 1.

The offline shell needs the production build:

```
npm run build -w @plainsight/observer
npm run preview -w @plainsight/observer     # in place of the observer dev server
```

1. Load the observer app once. In DevTools, Network tab, set "Offline".
2. File a typed report, then a voice report. Expect an offline pill and both reports in a local queue.
3. Set the network back to "No throttling". Expect both reports to send by themselves and reach the dashboard.
4. On the iPhone this needs the HTTPS tunnel (`docs/IOS_NOTES.md`, section 2). `adb reverse` would fake the result on Android.

## 6. Tamper evidence (8 min). Demo moment 2.

Follow `docs/demo/moment-2.md` from section 2: file a report, copy the receipt, edit the row in the database, run the check on the Integrity page, then check the receipt. Expect a flag on the edited report and a receipt that still proves the original.

## 7. Coordinator decisions (5 min)

1. Reject one report. Expect the app to demand a reason.
2. Observer: "My reports" shows "not accepted" with the kind of reason.
3. Look for a delete button. Expect none.
4. File two reports about one incident at one polling unit. Merge them, if the review desk offers it.

## 8. Red lines (5 min)

1. Type a report that names an invented person. Take the name from `eval/data/masking_cases.csv`, which holds invented names made for this test. Export the report from the dashboard. Expect the name masked.
2. Open an invite link that you have used. Expect a refusal.
3. Open the dashboard in a private window with no sign-in and try the audio address of a report. Expect a refusal.

## After the trial

List what broke, with the scenario number. Give the list to Claude Code with `prompts/10-submission-day.md`: a blocking bug is in scope there.
