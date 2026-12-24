# Plain Sight design guide

The reference for how both apps look and behave. Claude Code reads this file and the named screen before it builds any UI. Tofa and Bunmi change the design in the Claude Design canvas, then re-export.

- Canvas: "Plain Sight: app screens" in Claude Design (Tofa's account). Exported on 30 Nov 2026.
- `screens/*.html`: each screen as a standalone page. Open `screens/index.html` in a browser.
- `screens/png/*.png`: the same screens as images.
- `tokens.css`: colour, type, space and radius as CSS variables.
- `fonts/`: self-hosted font files with their licences.

Status: first version. Sample data in the screens is fictional. Items that still need a person sit in section 12.

## 1. Direction

**Green-white-green, calm and civic.** Deep Nigerian green on a soft white ground, one amber accent for attention, a flag band across the top of each screen and a quiet woven check on dark surfaces. One job per screen, large controls, short words.

The brief from Tofa: user friendly, proudly Nigerian, modern, calm, and equally good on a phone and a desktop.

## 2. Nigerian and nonpartisan

The look says Nigeria. It favours no party, no region and no institution.

**Use**

- The flag's green and white, as colour and as the band.
- The woven check, a nod to strip weaving found across the country.
- Andika, a typeface SIL built for literacy and new readers, which draws each Hausa, Yorùbá and Igbo letter.
- All five languages with equal weight in any language list, in one fixed order: Hausa, Yorùbá, Igbo, Pidgin, English (the order the team's plan uses).

**Avoid**

- The coat of arms, the INEC logo or name, and any government seal. The app is an independent prototype and must look like one.
- Party colours, logos and symbols in any form. Red sits out of the palette for that reason; amber does the warning work.
- Motifs tied to one ethnic group or region.
- Photos of real people, real polling units or real ballots.
- Maps that suggest precise observer locations.

## 3. Colour

Variables live in `tokens.css`. Contrast figures are measured (WCAG 2.x ratio).

| Token | Hex | Role | Contrast |
| --- | --- | --- | --- |
| `--ps-green-900` | `#0B3D2A` | Sidebar, hero, selected filter | White text 12.2 |
| `--ps-green-700` | `#006B40` | Primary buttons, links, record button | White text 6.6; on ground 6.1 |
| `--ps-green-500` | `#008751` | Flag green: band, waveform, decoration | White text 4.6. Keep text off it below 18 px. |
| `--ps-green-100` | `#DCEFE4` | Success tint, icon tiles, record ring | Green-900 text 9+ |
| `--ps-green-50` | `#EEF6F1` | Selected rows, quiet panels | |
| `--ps-ink` | `#10231A` | Text | On ground 15.1 |
| `--ps-ink-soft` | `#44554C` | Secondary text, captions | On white 7.9; on ground 7.3 |
| `--ps-line` | `#D5DDD7` | Borders | |
| `--ps-ground` | `#F6F5EF` | Page background | |
| `--ps-surface` | `#FFFFFF` | Cards, inputs | |
| `--ps-amber-900` | `#6B3600` | Alarm banner, reject and revoke buttons, severity 4 | White text 9.8 |
| `--ps-amber-700` | `#7A4300` | Text on amber tint | On amber-100 6.8 |
| `--ps-amber-100` | `#FBEBD0` | Waiting, offline, "not reviewed" | |
| `--ps-blue-700` | `#1D4E89` | In review, linked reports, focus ring | On blue-100 7.2 |
| `--ps-blue-100` | `#E6EEF8` | Information tint | |

Rules:

- Colour carries meaning only beside an icon or a word. Status chips show both.
- Severity uses one hue in five lightness steps plus the digit. Dark text on 0 to 3, white on 4.
- Green means brand and "verified". It does not mean "low severity".
- Body text meets 4.5:1. Large text and icons meet 3:1. Check any new pair before use.

## 4. Type

| Use | Family | Size and weight |
| --- | --- | --- |
| Text, buttons, headings, any string that gets translated | Andika | 400 and 700 |
| Wordmark, digits (timers, severity, counts, fingerprints) | Bricolage Grotesque | 700 and 800 |

- Measured coverage: Andika (latin, latin-ext and vietnamese subsets) holds each letter and tone mark for Hausa (ɓ ɗ ƙ), Yorùbá (ẹ ọ ṣ with tones) and Igbo (ị ọ ụ ṅ). Bricolage Grotesque lacks several of them. Keep Bricolage away from translated text.
- The vietnamese subset carries ẹ, ọ, ị, ụ and the combining tone marks. Ship it. The name misleads.
- Sizes: 13 px captions, 14 to 16 px body, 16 px inputs (smaller text makes iOS zoom the page), 18 px reading text on the review desk, 20 px phone titles, 28 px page titles.
- Line height 1.5 for body. Tone marks stack above letters, so keep line height at 1.4 or more for Yorùbá and Igbo text.
- Translated strings run 30 to 40% longer than English. Let buttons wrap to two lines; clip nothing.
- Sentence case throughout. No all-caps labels.

**Fonts are self-hosted.** `fonts/fonts.css` declares each subset with a `unicode-range`, so a browser downloads the larger subsets only when a page uses those letters. The apps make no request to Google Fonts or any other third party (`docs/SECURITY.md`, S7). The service worker precaches the font files so offline screens keep their type. Observer app: Andika only, with the wordmark drawn as SVG, to protect the 200 KB budget. Dashboard: both families.

## 5. Components

Read the markup in the screens for exact values. Each component uses the tokens.

| Component | Where to see it | Notes |
| --- | --- | --- |
| Flag band | Top of each screen | 6 px. Decorative: `aria-hidden`. |
| Weave surface | Sidebar, join hero, sign-in panel | Dark green only. White or green-200 text on it. |
| App mark and wordmark | Headers | A placeholder mark: an eye in a rounded square. |
| Primary button | "Save report", "Confirm", "Sign in" | 56 px high, green-700, white bold text. One per screen. |
| Secondary button | "Type a report instead", "Merge" | 48 px, 1.5 px green-700 border, green text. |
| Caution button | "Reject with a reason", "Revoke" | 48 px, amber-900 border and text. Opens a confirm step. |
| Row button | "Language: Hausa · Change", polling unit card | White card, value in bold, "Change" in green. |
| Field | Search, note, username, password | 48 to 52 px, visible `<label>` above, 16 px text. |
| Chip filter | Queue filters, breadcrumb chips | 44 px, pill. Selected: green-900 with white text and `aria-pressed`. |
| Status chip | My reports, queue, devices | Icon plus word. See the status table in section 8. |
| Severity badge | Queue rows, AI card | 52 to 56 px square, digit in Bricolage, `aria-label` "Severity 4, critical". Dashed outline with "?" when the AI abstains. |
| Banner | Offline, signature valid, tamper alarm | Tint for information, green-100 for verified, amber-900 with white text for the alarm (`role="alert"`). |
| Record button | New report | 168 px circle, green-700, 12 px green-100 ring. |
| Audio player | Check and send, review desk | Play button, waveform, time, speed on the desk. |
| AI suggestion card | Review desk | Dashed border and ground fill set it apart from human decisions. Chip reads "Not reviewed" until a coordinator acts. |
| Decision panel | Review desk | Category, severity 0 to 4, four actions with keyboard hints. |
| Receipt | Receipt screen | Status, QR code, three facts, verification banner, plain-words limit. |
| Bottom navigation | Observer phone | Three items, 64 px, icon plus label, 3 px green marker on the current one. |
| Sidebar | Dashboard and observer desktop | 220 px, weave surface, white pill on the current item. |

Icons: simple 2 px stroke outlines, drawn inline as SVG. No icon font, no emoji.

## 6. Layout on phone and desktop

One codebase per app serves each width. The phone screens in `screens/` sit in a fixed 390 px frame for reference only. Build fluid.

**Observer app**

| Width | Layout |
| --- | --- |
| Under 900 px | One column, full width with 20 px side padding. Bottom navigation. Primary action pinned near the bottom of the screen within thumb reach. |
| 900 px and up | Sidebar on the left. Content in a centred column with a 980 px limit: the report card beside recent reports (`observer-07-new-report-desktop`). The space bar starts and stops recording. |

**Dashboard**

| Width | Layout |
| --- | --- |
| Under 900 px | Top bar with a menu button; the sidebar becomes a drawer. One column in this order: audio, English, original, AI suggestion, decision, linked reports, signature (`dashboard-06-review-phone`). Queue rows stack their parts. |
| 900 to 1100 px | Sidebar plus one content column. |
| 1100 px and up | Sidebar plus two columns on the review desk: evidence on the left (3 parts), suggestion and decision on the right (2 parts). |

Rules:

- Use flex and grid with `gap`, `flex-wrap`, `minmax()` and `clamp()`. Fixed pixel widths belong to icons and tap targets only.
- Each layout works from 320 px to 1920 px with no horizontal scroll.
- Respect safe areas on phones: `env(safe-area-inset-bottom)` under the bottom navigation. Use `100dvh` for full-height screens, since `100vh` hides content behind Safari's toolbar on an iPhone.
- The layout survives 200% text zoom and the user's font-size setting. Use `rem` for type.
- Tap targets are 44 px or more with 8 px between them.

## 7. Screens and the states behind them

The canvas draws one state per screen. Build the listed states too, in the same style.

| Screen | File | Also build |
| --- | --- | --- |
| Join by invite | `observer-01-join` | Invite expired or used (one clear message, no retry loop). Browser lacks a needed feature. Storage permission refused. Already set up. iPhone guidance from `docs/IOS_NOTES.md`, section 5. |
| Choose a polling unit | `observer-02-polling-unit` | State, LGA and ward pickers. No search results. List loads from cache offline. |
| New report | `observer-03-new-report`, `observer-07-new-report-desktop` | Online and offline pills. Microphone permission refused, with steps to fix it. Typed report: a large text box in place of the record button. Language picker sheet with the five languages. |
| Check and send | `observer-04-check-and-send` | Recording in progress: the clip card shows a live timer and waveform, and the primary button reads "Stop". Playback in progress. 2-minute limit reached. |
| My reports | `observer-05-my-reports` | Empty state. Sending. Failed with "Try again". Each status in section 8. |
| Receipt | `observer-06-receipt` | Check in progress. Check failed (amber alarm: "This receipt does not match the public log"). No network: "Signature valid. Log check needs network." Full details view with complete hashes. |
| Settings | Not drawn | Language, storage used, queue size, device fingerprint, "About and privacy". No account, no profile. |
| Sign in | `dashboard-01-sign-in` | Wrong details (one generic message). Too many attempts. Session expired. |
| Review queue | `dashboard-02-queue` | Empty queue. Loading. Failed AI job on a row. Export dialog (CSV or JSON, masked names by default, count of reports, an audit note). |
| Review desk | `dashboard-03-review`, `dashboard-06-review-phone` | Typed report (no audio card). AI abstained (no suggestion, "Needs manual review"). Audio deleted. Reviewed state with the decision and who made it. Reject dialog with a reason list. Merge picker. Signature check failed. |
| Invites and devices | `dashboard-04-invites-devices` | No devices yet. Revoke confirm dialog. Admin-only notice for coordinators. |
| Integrity | `dashboard-05-integrity` | The drawn state is the alarm. The passing state swaps the alarm for a green-100 banner: "Log intact. 415 entries and 87 reports checked." Check running. |

Sample content to replace before the demo: the Hausa transcript placeholder (a native speaker supplies it), the QR placeholders (the app renders real codes), and the model id placeholders.

## 8. Words

Plain, short, calm. The observer may read in a second language, under stress, in bright sun.

- Say what happened and what happens next: "Saved on this phone. Sends when you have network."
- No blame and no jargon. "Signature", "receipt" and "log" are the only technical words an observer meets, each explained once.
- Label AI output each time it appears: "AI suggestion", "machine translation", "Not reviewed".
- State limits where they matter. The receipt screen says what a receipt proves and what it leaves open.
- No report text in notifications, page titles or the browser tab.
- Dates and times in the phone's local time, 24-hour clock, day before month ("30 Nov 2026, 09:21").

**Status wording**

| State | Observer sees | Chip |
| --- | --- | --- |
| Queued on the phone | Waiting to send | Amber tint, clock |
| Uploading | Sending | Amber tint, arrow |
| Upload failed | Not sent. Try again. | Amber-900 outline, alert |
| Received | Received, in review | Blue tint, eye |
| Confirmed or corrected | Confirmed | Green tint, check |
| Merged | Confirmed, joined with another report | Green tint, check |
| Rejected | Not accepted, with the coordinator's reason | Neutral tint, dash |

Each string lives in the message catalogue. A Hausa, Yorùbá, Igbo or Pidgin string stays marked unreviewed until a native speaker signs it off.

## 9. Accessibility

Target: WCAG 2.2 AA.

- Real elements: `<button>`, `<a href>`, `<input>` with a visible `<label>`, `<fieldset>` and `<legend>` for groups.
- A visible focus ring on each control: 3 px blue-700 with a 2 px offset (`tokens.css`).
- Each icon-only control has an `aria-label`. Decorative SVG has `aria-hidden="true"`.
- Status changes announce themselves: `role="status"` for saved and sent, `role="alert"` for the tamper alarm and errors.
- The record button works with touch, mouse, Enter and the space bar. Recording state shows in text, colour and the timer.
- Review actions have keyboard shortcuts (C, E, M, R) that fire only when no text field has focus.
- No information by colour alone, by sound alone or by motion alone.
- Honour `prefers-reduced-motion`. Motion stays small anyway: a 150 ms fade on state changes, a slow pulse on the record ring while recording.
- Low literacy: one action per screen, an icon beside each key label, numbers as digits. Spoken prompts are a stretch goal.

## 10. Trust cues in the interface

The interface shows its checks and hides its secrets (`docs/SECURITY.md` has the rules behind each line).

- Show verification state where a decision happens: the signature banner on the review desk, the integrity pill on the queue, the receipt check on the phone.
- Show device ids, hashes and invite codes shortened ("9F3A…D04E", "…K7Q2"). The full value appears on request.
- An invite code shows once. The dashboard keeps no way to show it again.
- No observer name, phone number or location appears on any screen, because the system holds none.
- Destructive or weighty actions ask once more: revoke a device, reject a report, export unmasked names (admin only).
- The sign-in screen gives one generic error and states the session timeout.
- Inputs set `autocomplete` (`username`, `current-password`). The note field and report text set `autocomplete="off"`.
- The dashboard shows who is signed in on each page and offers "Sign out" in one tap.

## 11. Do not

- Add a delete button, a public share button or a social login.
- Use a map, a photo upload or a location prompt.
- Show a red and green pair, a party colour or a party symbol.
- Load a font, script, image or style from another origin.
- Add a component library that breaks the observer app's 200 KB budget.
- Put a gradient wash, a drop-shadow stack or an emoji in the interface.

## 12. Open items for a person

| Item | Owner | By |
| --- | --- | --- |
| Native-speaker review of each translated string and the language labels | Bunmi | Not run. The team had no participants and recruits none before submission. |
| A real Hausa sample report for the review desk | Bunmi | Fri 4 Dec |
| Final name and mark (the eye mark is a placeholder) | Tofa and Bunmi | Thu 10 Dec |
| Dashboard layout review | Bunmi | Fri 4 Dec |
| Usability test of the observer flow with 3 to 5 people | Bunmi | Not run. The team had no participants and recruits none before submission. |
