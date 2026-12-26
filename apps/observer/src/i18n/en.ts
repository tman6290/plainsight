// English message catalogue: the source for each string the observer sees.
// Add a key here, then use it through t(). Keep words plain, short and calm
// (design/DESIGN.md, section 8). Placeholders look like {name}.

export const en = {
  "app.name": "Plain Sight",

  "nav.main": "Main",
  "nav.report": "Report",
  "nav.reports": "My reports",

  "net.online": "Online",
  "net.offline": "Offline",

  "unit.label": "Polling unit",
  "unit.change": "Change",

  "report.title": "What did you see?",
  "report.intro": "Say it in your own words, in your own language.",
  "report.recordLabel": "Start recording",
  "report.tap": "Tap to record",
  "report.click": "Click to record",
  "report.limit": "Up to 2 minutes.",
  "report.limitDesktop": "Or press the space bar. Up to 2 minutes.",
  "report.type": "Type a report instead",
  "report.privacy": "No name. No location.",

  "language.prefix": "Language:",
  "language.notSet": "Not set",
  "language.change": "Change",
  "language.title": "Language of your report",
  "language.help": "This is optional. It helps your coordinator.",
  "language.done": "Done",

  "check.back": "Back",
  "check.title": "Check your report",
  "check.titleRecording": "Recording",
  "check.titleTyping": "Type your report",
  "check.clipLabel": "Your recording",
  "check.recording": "Recording",
  "check.stop": "Stop",
  "check.waiting": "Waiting for the microphone",
  "check.waitingHelp": "Choose Allow when your browser asks.",
  "check.play": "Play recording",
  "check.pause": "Pause recording",
  "check.recordAgain": "Record again",
  "check.spokenIn": "Spoken in",
  "check.noteLabel": "Add a note",
  "check.optional": "(optional)",
  "check.notePlaceholder":
    "Anything to add? For example, the time it happened.",
  "check.textLabel": "Your report",
  "check.textPlaceholder": "Write what you saw.",
  "check.counter": "{count} of {max}",
  "check.save": "Save report",
  "check.saving": "Saving",
  "check.saveHint":
    "Saved on this phone first. Sends to your coordinator when you have network.",
  "check.notSaved":
    "This phone could not save the report. Free some storage and tap Save again.",
  "check.limitHit":
    "The 2-minute limit stopped your recording. You can save it or record again.",

  "mic.deniedTitle": "The microphone is blocked",
  "mic.deniedIntro": "Plain Sight needs the microphone to record. To allow it:",
  "mic.step1":
    "Open your browser settings for this site. On an iPhone, use Safari.",
  "mic.step2": "Find Microphone and choose Allow.",
  "mic.step3": "Come back here and tap Try again.",
  "mic.retry": "Try again",
  "mic.typeInstead": "Type a report instead",
  "mic.unsupportedTitle": "This browser cannot record",
  "mic.unsupportedHelp": "You can type your report instead.",
  "mic.failedTitle": "The recording did not work",
  "mic.failedHelp": "Try again, or type your report instead.",

  "unit.title": "Choose your polling unit",
  "unit.back": "Back",
  "unit.searchLabel": "Search by unit code or ward",
  "unit.searchPlaceholder": "SIM-00317",
  "unit.crumbs": "Your choices",
  "unit.crumbAria": "Change: {name}",
  "unit.pickState": "Choose a state",
  "unit.pickLga": "Choose a local government area",
  "unit.pickWard": "Choose a ward",
  "unit.inWard": "{count} units in this ward",
  "unit.results": "{count} results",
  "unit.resultsOne": "1 result",
  "unit.noResults":
    "No polling unit matches. Check the code or try the ward name.",
  "unit.moreResults": "Showing the first {count}. Type more to narrow it down.",
  "unit.loading": "Loading polling units",
  "unit.loadFailed": "The polling units did not load.",
  "unit.loadFailedHelp": "Check your network and try again.",
  "unit.tryAgain": "Try again",
  "unit.use": "Use {id}",
  "unit.useNone": "Choose a unit",
  "unit.note": "Prototype data. These polling units are fictional.",

  "reports.title": "My reports",
  "reports.recent": "Recent reports",
  "reports.all": "All my reports",
  "reports.none": "Nothing filed yet.",
  "reports.empty": "No reports yet",
  "reports.emptyHelp": "Reports you file on this phone appear here.",
  "reports.emptyAction": "Make a report",
  "reports.voice": "Voice {time}",
  "reports.typed": "Typed",
  "reports.retry": "Try again",
  "reports.lost": "This phone could not keep this report. File it again.",
  "reports.failedHelp": "The server did not accept this report yet.",
  "reports.revoked":
    "An admin withdrew this phone's access. Ask your coordinator.",
  "reports.conflict": "The server already holds a report under this number.",
  "reports.offline":
    "You are offline. Saved on this phone. Sends when you have network.",
  "reports.sendsOnOpen":
    "On this phone, waiting reports send while the app is open. Open it when you have network.",
  "reports.queueLarge":
    "{count} reports wait on this phone. Find network soon so they can send. The phone keeps each one until then.",

  "join.headline": "Report what you see, in your own language.",
  "join.intro":
    "Your observer group invited this phone. Setup takes a few seconds.",
  "join.point1Title": "No name, no phone number.",
  "join.point1Text": "The app asks for neither.",
  "join.point2Title": "No location tracking.",
  "join.point2Text": "You choose your polling unit from a list.",
  "join.point3Title": "Signed on this phone.",
  "join.point3Text": "You keep a receipt for each report.",
  "join.setUp": "Set up this phone",
  "join.working": "Setting up",
  "join.continue": "Continue",
  "join.inviteNote": "Invite ending {tail}. It works once, on one phone.",
  "join.inviteNoteNone": "An invite works once, on one phone.",
  "join.codeLabel": "Invite code",
  "join.codeHelp":
    "Open the invite link from your coordinator, or paste the code here.",
  "join.inviteDead":
    "This invite does not work. It may be used or expired. Ask your coordinator for a new one.",
  "join.failed.network":
    "No connection to the server. Check your network and tap again.",
  "join.failed.busy":
    "Many phones are setting up. Wait a minute and tap again.",
  "join.failed.browser":
    "This browser could not keep the phone's key. Leave private browsing, or use another browser.",
  "join.unsupportedTitle": "This browser cannot run Plain Sight",
  "join.unsupported.insecure":
    "Open the invite link as you received it. The address must start with https.",
  "join.unsupported.crypto":
    "This browser cannot sign reports. Update it, or use Chrome or Safari.",
  "join.unsupported.storage":
    "This browser cannot store the phone's key. Leave private browsing, or use Chrome or Safari.",
  "join.doneTitle": "This phone is set up",
  "join.storageRefused":
    "This browser may clear the app's storage if you do not open it for a while. Open the app at least once a week. If this phone loses its key, ask your coordinator for a new invite.",
  "join.alreadyTitle": "This phone is already set up",
  "join.alreadyHelp": "An invite sets up one phone, once. You can report now.",
  "join.iphone":
    "On an iPhone, set up in Safari and keep using Safari. Do not add the app to the Home Screen.",

  "update.ready": "A new version of the app is ready. Your saved reports stay.",
  "update.apply": "Update",

  "status.waiting": "Waiting to send",
  "status.sending": "Sending",
  "status.sent": "Received, in review",
  "status.failed": "Not sent",
  "status.confirmed": "Confirmed",
  "status.merged": "Confirmed, joined with another report",
  "status.rejected": "Not accepted",

  "reason.duplicate": "The same report arrived twice.",
  "reason.not_an_incident": "Not about the election process.",
  "reason.unclear": "Too unclear to use.",
  "reason.test_report": "A test or practice report.",
  "reason.wrong_unit": "Filed under the wrong polling unit.",
  "reason.other": "The coordinator gave another reason.",
  "reports.reasonPrefix": "Coordinator's reason:",
  "reports.statusChecked":
    "A coordinator reviews each report. The outcome shows here once your phone is online.",

  "reports.receipt": "Receipt",

  "receipt.title": "Receipt",
  "receipt.back": "Back to my reports",
  "receipt.loading": "Loading the receipt",
  "receipt.none":
    "This phone holds no receipt for this report. A report sent before receipts existed has none.",
  "receipt.received": "Received and logged",
  "receipt.qrLabel":
    "QR code of this receipt. Scan it with any phone camera to check the receipt.",
  "receipt.unit": "Polling unit",
  "receipt.logEntry": "Log entry",
  "receipt.fingerprint": "Fingerprint",
  "receipt.limit":
    "This receipt proves the server received this exact report at this time, unchanged since. It says nothing about whether a report is true. A coordinator reviews each one.",
  "receipt.checkAgain": "Check this receipt again",
  "receipt.showDetails": "Show full details",
  "receipt.hideDetails": "Hide full details",
  "receipt.detailsTitle": "Full details",
  "receipt.detailsHelp":
    "Anyone can check this receipt on the verify page. It holds no words from your report.",
  "receipt.copy": "Copy the receipt",
  "receipt.copied": "Receipt copied",
  "receipt.d.report": "Report id",
  "receipt.d.received": "Received (UTC)",
  "receipt.d.payload": "Hash of the signed report",
  "receipt.d.entry": "Log entry and its hash",
  "receipt.d.key": "Server key id",
  "receipt.d.signature": "Server signature",

  "check.checking": "Checking this receipt",
  "check.signatureValid": "Signature valid.",
  "check.matches": "Matches the public checkpoint from {time}.",
  "check.needsNetwork": "Log check needs network.",
  "check.awaiting":
    "The next public checkpoint will cover it. Check again in a few minutes.",
  "check.keyFromServer":
    "This phone held no copy of the server key. The server supplied the key during this check.",
  "check.noKey":
    "This phone has not seen the server's key yet. Connect to the network and check again.",
  "check.failed": "This receipt does not match the public log.",
  "check.reason.signature": "The server key did not sign it.",
  "check.reason.key": "It names a server key that the server does not list.",
  "check.reason.checkpoint": "The latest checkpoint's signature is not valid.",
  "check.reason.entryMissing": "The log has no entry at its position.",
  "check.reason.entryMismatch":
    "The log entry at its position holds a different record.",
  "check.reason.chain":
    "The log between its entry and the latest checkpoint does not add up.",
  "check.reason.rewritten":
    "The log now differs from a checkpoint this phone kept.",
  "check.reason.otherReport":
    "The server confirmed a different report from the one this phone sent.",
  "check.reason.other": "The check could not finish.",

  "verify.title": "Check a receipt",
  "verify.intro":
    "Paste a receipt, or scan the QR code on an observer's receipt screen with your phone camera. This page checks it against the public log.",
  "verify.label": "Receipt",
  "verify.check": "Check this receipt",
  "verify.unreadable":
    "This is not a receipt. Paste the whole text, or scan the QR code again.",
  "verify.resultTitle": "What the receipt says",
  "verify.report": "Report id",
  "verify.received": "Received",
  "verify.key": "Server key",
  "verify.noText":
    "A receipt holds no words from a report, and this page shows none.",

  "trust.warning":
    "The server's log changed after a checkpoint this phone kept. Your receipts still prove what you sent. Tell your coordinator.",

  "date.months": "Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec",
} as const;

export type MessageKey = keyof typeof en;
