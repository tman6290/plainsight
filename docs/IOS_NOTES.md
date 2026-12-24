# iPhone and Safari notes

Tofa's test phone is an iPhone. Bunmi's is an Android, and the sprint plan runs demo moment 1 on it. The team needs both platforms to work. This file lists how iPhones differ and what the build does about each difference.

Checked against WebKit and Apple sources on 30 Nov 2026. Browser behaviour changes between releases: test each point on the phone before relying on it, and record the iOS version tested.

## 1. One engine

Each browser on an iPhone runs WebKit. Chrome on iPhone behaves like Safari. Test in Safari.

## 2. Reaching the dev server

An iPhone has no `adb reverse`. The microphone, Web Crypto and service workers need a secure context, and `http://192.168.x.x` is none.

- **Default: an HTTPS tunnel** to the observer dev server on port 5173. Add the tunnel's host to Vite's `server.allowedHosts`. The tunnel exposes the dev server to the internet: synthetic data only, and close it after the session (`docs/SECURITY.md`, S10.3).
- **Private alternative: a local certificate.** Create a local certificate authority with `mkcert`, serve the dev server over HTTPS on the laptop's Wi-Fi address, install the authority's root certificate on the iPhone and switch on full trust for it in Settings. Traffic stays on the home network.

Ask Tofa before installing either tool.

## 3. Recording

- Safari records `audio/mp4` (AAC). Newer versions also offer WebM with Opus: Safari on iOS 26.5 recorded `audio/webm;codecs=opus` in the 30 Nov test. Choose the type with `MediaRecorder.isTypeSupported`, WebM first, MP4 second.
- Use Safari on an iPhone. Another browser app showed the microphone as blocked in the 30 Nov test.
- The API, the audio hash and the AI service treat both formats alike. `ffmpeg` decodes both.
- Recording and playback start from a tap. Start neither from a timer or a page load.
- Safari may ask for the microphone again in a later session. Explain the prompt in plain words before it appears, and show the fix when the answer was "Don't Allow".

## 4. No background upload

Safari has no Background Sync. The queue sends when the app opens, when the `online` event fires and after each new report. The app says so on an iPhone.

Demo moment 1 works on an iPhone when the app stays open in the foreground: airplane mode off, the `online` event fires, the queue sends.

## 5. Storage, and the device key

Two facts shape enrolment on an iPhone:

- A web app added to the Home Screen keeps its own storage, apart from the Safari tab. A device key created in the tab does not exist in the Home Screen app, and the reverse.
- Safari deletes a site's script-writable storage after seven days without a visit. Home Screen apps count their own days of use.

What the build does (prompt 04):

1. The observer enrols in the place they will report from. After enrolment in a Safari tab, the app shows no "Add to Home Screen" hint, because the installed copy would start with no key.
2. Run one experiment first: open an invite link in Safari, add the page to the Home Screen before enrolling, open the new icon, and see whether the invite code in the URL fragment survives. If it does, offer "install first, then set up" on iPhones. If it does not, iPhones use the Safari tab. Record the result in section 9 of `docs/ARCHITECTURE.md`.
3. Call `navigator.storage.persist()` at enrolment and tell the observer the result.
4. A lost key means a new invite from the coordinator. The old device stays in the log, and the coordinator revokes it.
5. State both limits in `docs/SAFETY_AND_LIMITATIONS.md`.

Check on the phone: a non-extractable P-256 key stored in IndexedDB survives closing Safari and restarting the phone.

## 6. Install

iPhones raise no install prompt. The path is Share, then "Add to Home Screen". Show those steps only when point 5 allows installation.

## 7. Layout

- Use `100dvh` for full-height screens. `100vh` hides content behind Safari's toolbar.
- Add `viewport-fit=cover` and pad with `env(safe-area-inset-*)`.
- Keep input text at 16 px or more. Smaller text makes Safari zoom the page on focus.
- The design screens use 390 by 844, the screen of an iPhone 12 to 14. Newer models run a few points wider and taller.

## 8. Android stays in scope

Background Sync, the install prompt and `adb reverse` all behave differently on Android, and the plan names Android for demo moment 1. Use Bunmi's Android phone for the prompt 04 test session and demo moment 1. The usability tests planned on it: Not run. The team had no participants and recruits none before submission. Until then, Chrome's device toolbar on the laptop covers layout only.

## 9. Test log

| Date | Phone and iOS version | What was tested | Result |
| --- | --- | --- | --- |
| 30 Nov 2026 | Tofa's iPhone, iOS 26.5, Safari, through a Cloudflare quick tunnel | Prompt 01, check 4: pick a unit, record, save, see the report on the dashboard | Passed in part. The server stored a 14.9-second mono clip (95 KB) for SIM-00037, and Tofa saw the report on the dashboard. Safari recorded `audio/webm;codecs=opus`, not `audio/mp4`: this iOS version offers WebM, and the app asks for WebM first. Tofa did not state whether the clip played on the dashboard. |
| 30 Nov 2026 | Same | Prompt 01, check 5: a typed report from the phone | Not shown. The server holds no typed report from the phone for this session. Repeat it in the next phone session. |
| 30 Nov 2026 | Same phone, a browser other than Safari | Tap the record button | The app showed "The microphone is blocked". The same page worked in Safari. Cause not confirmed: a third-party browser needs its own microphone permission in iOS Settings. |
| 30 Nov 2026 | Same | `audio/mp4` recorded by Safari, and its playback on the dashboard | Not tested on a phone: Safari chose WebM. Covered only by the API tests and a laptop check with a clip made by `ffmpeg`. An older iPhone would exercise it. |
| 1 Dec 2026 | None: desktop browser only | Prompt 04: enrolment, the non-extractable key in IndexedDB, signing, the offline queue, the service worker | Passed in the desktop browser. Not run on the iPhone yet. Still to do on the phone, and to record here with the iOS version: the Home Screen experiment (section 5, point 2), the key surviving a closed Safari and a restart, `navigator.storage.persist()`'s answer, and demo moment 1 three times with the app in the foreground. Until the experiment runs, the app tells iPhone users to set up in Safari and not to add it to the Home Screen. |
| 1 Dec 2026 | Tofa's iPhone, Safari, through a Cloudflare quick tunnel to the production build. iOS version not restated (26.5 on 30 Nov) | Prompt 04, Home Screen experiment (section 5, point 2): open an invite link, add the page to the Home Screen before setup, open the icon | The invite code did not survive. The Home Screen copy opened the join screen with an empty "Invite code" field. The rule stands: on an iPhone, set up in Safari and do not add the app to the Home Screen. |
| 1 Dec 2026 | Same | Prompt 04: set up with an invite in Safari, and the answer of `navigator.storage.persist()` | Set-up worked: the server holds one new device, enrolled at 21:47 UTC. The app showed the note that the browser may clear storage, so Safari refused persistent storage. |
| 1 Dec 2026 | Same | Prompt 04, check 9: the device key after Safari was closed and the phone restarted | Passed, as Tofa reported it: the app opened on the report screen, not the join screen. The server holds no report received after the restart, so a signature made with the kept key was not checked. File one report in the next phone session to close that. |
| 1 Dec 2026 | Same | Prompt 04, check 2: demo moment 1, three timed runs in Hausa | Not run. No Hausa speaker was on hand, and no run was timed. Tofa reported that the switch between airplane mode and the network worked. The server holds one voice report from the phone that evening, with no language hint: captured at 21:51:58 UTC and received at 21:52:56 UTC. Still to do: three timed runs with a Hausa speaker, and the translation checked on the dashboard. |
| 2 Dec 2026 | None: desktop browser at 375 px wide | Prompt 05: the receipt screen, "Check this receipt again", the public verify page, the checkpoint kept on the phone | Passed in the desktop browser. Not run on the iPhone. Still to do on the phone: open a receipt, switch on airplane mode and check it again (expected: "Signature valid. Log check needs network."), scan the receipt's QR code with a second phone's camera, and check that the app still opens after the IndexedDB upgrade to version 2 with a key enrolled before it. |
| 2 Dec 2026 | None: headless Chrome at 320, 390 and 1280 px, scripted | Prompt 06: "My reports" reads each report's outcome with a signed request (confirmed, joined with another report, not accepted with a reason) | Passed in the desktop browser. Not run on the iPhone. Still to do on the phone: file a report, review it on the dashboard, reopen the app and check the outcome appears; check the outcome survives a closed Safari. |
