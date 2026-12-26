/** Every string the dashboard shows. A later wording change costs this one file. */
export const messages = {
  pageTitle: "Review queue",
  navLabel: "Main",
  navQueue: "Queue",
  navInvites: "Invites and devices",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  loading: "Loading reports…",
  empty:
    "No reports yet. Reports appear here within a few seconds of being filed.",
  footer:
    "Each report waits for a coordinator's decision. Nothing here is verified yet.",
  notReviewed: "Not reviewed",
  voiceNotTranscribed: "Voice report. Not transcribed yet.",
  noText: "No text.",
  languageNotSet: "Language not set",
  voice: "Voice",
  typed: "Typed",
  connectionLost: "Connection lost. Trying again.",
  loadErrorTitle: "The report list did not load.",
  loadErrorBody: "Check the connection. The page keeps trying.",
  tryAgain: "Try again",
  rejected: "The server refused the request for the report list.",
  transcriptUnclear: "Transcript unclear. Listen to the audio.",
  aiSuggests: "AI suggests",
  aiNone: "No AI check for this report.",
  aiWorking: "Working on it…",
  aiFailed: "The AI check failed. Read this report by hand.",
  aiAbstained: "Nothing. Low confidence.",
  needsManualReview: "Needs manual review",
  aiCardTitle: "AI suggestion, not reviewed",
  aiDetails: "Show the AI's working",
  machineTranslation: "Machine translation into English",
  transcriptLabel: "Machine transcript",
  reasonLabel: "Reason",
  confidenceLabel: "Confidence",
  modelsLabel: "Models",
  severityNone: "Severity not suggested",
  severity: (level: number, label: string): string =>
    `Severity ${level}, ${label}`,
  confidenceAria: (value: string): string => `Confidence ${value}`,
  modelSpeech: (id: string, version: string): string =>
    `Speech: ${id} @ ${version}`,
  modelTranslation: (id: string, version: string): string =>
    `Translation: ${id} @ ${version}`,
  modelTriage: (id: string, version: string): string =>
    `Triage: ${id} @ ${version}`,
  subtitle: (total: number): string =>
    `${total} ${total === 1 ? "report" : "reports"} · newest first`,
  countLabel: (total: number): string =>
    `${total} ${total === 1 ? "report" : "reports"} in the queue`,
  audioLabel: (puId: string): string => `Audio for polling unit ${puId}`,
  captured: (when: string): string => `captured ${when}`,
  received: (when: string): string => `received ${when}`,
  signedInAs: "Signed in as",
  signOut: "Sign out",
  checkingSession: "Checking your session…",

  signInTitle: "Coordinator sign in",
  signInIntro:
    "Your admin creates coordinator accounts. There is no public sign-up.",
  heroTitle: "The tool flags. People decide.",
  heroBody:
    "Observers report by voice in Hausa, Yorùbá, Igbo, Pidgin or English. You review each report before anyone acts on it.",
  heroNote:
    "Prototype for the #AI4Elections Hackathon 2026. Fictional polling units. Not approved for operational electoral deployment.",
  username: "Username",
  password: "Password",
  showPassword: "Show",
  hidePassword: "Hide",
  showPasswordLabel: "Show password",
  hidePasswordLabel: "Hide password",
  signIn: "Sign in",
  signingIn: "Signing in…",
  signInNote: "Sessions end after 30 minutes without activity.",
  signInInvalid:
    "The username or password is not right. Check both and try again.",
  signInTooMany: "Too many attempts. Wait a few minutes, then try again.",
  signInOffline:
    "No connection to the server. Check the connection and try again.",
  signInFailed: "Sign-in did not work. Try again in a moment.",
  sessionExpired: "Your session ended. Sign in again to carry on.",
  signInMissing: "Enter your username and password.",

  invitesTitle: "Invites and devices",
  invitesSub:
    "One invite sets up one phone. The system stores a device key and no name.",
  adminOnlyTitle: "Admin only",
  adminOnlyBody:
    "Only an admin can create invites and manage devices. Ask your admin if a phone needs one.",
  createInvitesTitle: "Create invites",
  observersLabel: "How many observers?",
  countHint: "Enter a number from 1 to 50.",
  expiryLabel: "Invites expire",
  expiryValue: (hours: number) =>
    hours % 24 === 0 && hours > 24
      ? `After ${String(hours / 24)} days`
      : `After ${String(hours)} ${hours === 1 ? "hour" : "hours"}`,
  createInvites: (count: number): string =>
    `Create ${count} ${count === 1 ? "invite" : "invites"}`,
  createInvitesGeneric: "Create invites",
  creatingInvites: "Creating…",
  inviteNote:
    "Each code shows once. Hand it over in person or by a private message.",
  createFailed:
    "The server did not create the invites. Check the connection and try again.",
  adminOnlyAction: "Only an admin can do this.",
  newInvitesTitle: "New invites",
  shownOnce: "· shown once",
  printAll: "Print all",
  copyLink: "Copy link",
  linkCopied: (code: string): string =>
    `Link copied for invite ending ${code}.`,
  copyFailed: "The link did not copy. Try again.",
  copyLinkLabel: (code: string): string =>
    `Copy link for invite ending ${code}`,
  expires: (when: string): string => `Expires ${when}`,
  qrLabel: (code: string): string => `QR code for invite ending ${code}`,
  invitesGone: "These codes disappear when you reload or sign out.",

  devicesTitle: "Devices",
  devicesEnrolled: (count: number): string => `· ${count} enrolled`,
  devicesLoading: "Loading devices…",
  devicesFailed: "The device list did not load.",
  devicesEmpty:
    "No devices yet. A phone appears here once an observer sets it up with an invite.",
  enrolled: (when: string): string => `Enrolled ${when}`,
  reportCount: (count: number): string =>
    `${count} ${count === 1 ? "report" : "reports"}`,
  lastReport: (when: string): string => `last at ${when}`,
  noReportsYet: "no reports yet",
  revokedOn: (when: string, by: string | null): string =>
    by === null ? `revoked ${when}` : `revoked ${when} by ${by}`,
  active: "Active",
  revoked: "Revoked",
  revoke: "Revoke",
  revokeLabel: (id: string): string => `Revoke device ${id}`,
  revokeNote:
    "Revoking stops new reports from that phone. Its earlier reports stay on record.",
  revokeDialogTitle: (id: string): string => `Revoke device ${id}?`,
  revokeDialogBody:
    "This phone can no longer send reports. Reports it has already sent stay on record. You cannot undo this.",
  revokeConfirm: "Revoke device",
  revoking: "Revoking…",
  cancel: "Cancel",
  revokeFailed:
    "The server did not revoke the device. Check the connection and try again.",
  revokeDone: (id: string): string => `Device ${id} revoked.`,

  navIntegrity: "Integrity",
  navAlert: (count: number): string =>
    `${count} ${count === 1 ? "alert" : "alerts"}`,
  integrityTitle: "Integrity",
  integrityLastCheck: (when: string, every: number): string =>
    `Last check ${when} · runs every ${every} minutes`,
  integrityNoCheckSub: (every: number): string =>
    `No check has run yet · runs every ${every} minutes`,
  runCheck: "Run check now",
  checking: "Checking…",
  checkRunning: "The check is running. It takes a few seconds.",
  checkFailedToRun:
    "The check did not run. Check the connection and try again.",
  integrityLoading: "Loading the integrity status…",
  integrityLoadErrorTitle: "The integrity status did not load.",
  integrityRejected: "The server refused the request for the integrity status.",
  noCheckYetTitle: "No check has run yet",
  noCheckYetBody:
    "The first check runs by itself soon. You can run one now with the button above.",
  bannerOk: (entries: number, reports: number): string =>
    `Log intact. ${entries} ${entries === 1 ? "entry" : "entries"} and ${reports} ${reports === 1 ? "report" : "reports"} checked.`,
  bannerOkBody:
    "Every entry links to the one before it. Every stored report matches what its observer signed.",
  bannerReports: (count: number): string =>
    count === 1
      ? "1 stored report differs from its signed original"
      : `${count} stored reports differ from their signed originals`,
  bannerReportsBody:
    "A stored record no longer matches what the observer signed when the report arrived.",
  bannerReportsChainOk:
    " The audit chain is intact, and the observer's receipt still proves the original.",
  bannerChain: (seq: number | null): string =>
    seq === null
      ? "The audit log is broken"
      : `The audit log is broken at entry #${seq}`,
  bannerCheckpoint: (seq: number | null): string =>
    seq === null
      ? "A checkpoint does not match the log"
      : `The checkpoint at entry #${seq} does not match the log`,
  bannerCheckpointBody:
    "The log no longer matches a checkpoint signed earlier. Compare it with the copies that observer phones keep.",
  chainReasons: {
    seq_gap: "An entry is missing from the numbered sequence.",
    prev_hash_mismatch: "This entry does not link to the entry before it.",
    entry_hash_mismatch:
      "This entry's contents no longer match the hash recorded for it.",
  },
  chainReasonUnknown: "The recorded hashes no longer line up.",
  openReport: "Open the report",
  test1Title: "Test 1: audit chain",
  test2Title: "Test 2: stored reports",
  passed: "Passed",
  failed: "Failed",
  failedCount: (count: number): string => `${count} failed`,
  chainOkLine: (entries: number): string =>
    `${entries} ${entries === 1 ? "entry" : "entries"} recomputed from the first one. No break.`,
  chainBrokenLine: (seq: number | null): string =>
    seq === null
      ? "The audit log is broken."
      : `The audit log is broken at entry #${seq}.`,
  checkpointsOkLine: (checked: number): string =>
    checked === 0
      ? "The server has signed no checkpoint yet."
      : `${checked} ${checked === 1 ? "checkpoint matches" : "checkpoints match"} the log.`,
  checkpointBadLine: (seq: number | null): string =>
    seq === null
      ? "A checkpoint does not match the log."
      : `The checkpoint at entry #${seq} does not match the log.`,
  reportsOkLine: (checked: number, failed: number): string =>
    `${checked - failed} of ${checked} reports match what their observers signed.`,
  moreFindings: (count: number): string =>
    `${count} more ${count === 1 ? "report also differs" : "reports also differ"}. Look at this one first, then run the check again.`,
  whatChanged: "What changed",
  reportRef: (id: string): string => `· report ${id}`,
  signedOriginal: "Signed original",
  signedOriginalAt: (seq: number): string =>
    `Signed original · log entry #${seq}`,
  storedNow: "Stored in the database now",
  fieldLabel: (field: string): string =>
    (
      ({
        pu_id: "Polling unit",
        captured_at: "Time on the phone",
        received_at: "Time received",
        text: "Report text (fingerprint)",
        input_mode: "Voice or typed",
        language_hint: "Language",
        audio_sha256: "Audio fingerprint",
        audio_mime: "Audio format",
        device_id: "Device",
        report_id: "Report id",
      }) as Record<string, string>
    )[field] ?? `Field: ${field}`,
  valueNone: "Nothing recorded",
  whatChangedNote:
    "The check compares each stored report with the hash and signature recorded when it arrived.",
  testNotes: {
    no_log_entry: "This report has no entry in the audit log.",
    payload_changed:
      "The stored report no longer has the hash that the log recorded when it arrived.",
    stored_hash_changed: "The stored hash differs from the hash in the log.",
    signature_changed: "The stored signature differs from the one in the log.",
    signature_invalid: "The device key does not verify the stored report.",
    device_key_changed:
      "The stored device key no longer matches the device it belongs to.",
    device_not_in_log: "This device has no enrolment entry in the audit log.",
    payload_unreadable: "The stored report is not in a readable format.",
    column_changed: "A stored field differs from what the observer signed.",
    received_at_changed:
      "The stored time of receipt differs from the logged time.",
    report_missing:
      "The log holds this report, and the database no longer does.",
    ai_output_changed: "A stored AI output no longer has the hash in the log.",
    ai_output_no_log_entry: "A stored AI output has no entry in the audit log.",
    ai_output_missing:
      "The log holds an AI output, and the database no longer does.",
    review_changed:
      "A stored review no longer has the hash that the log recorded when the coordinator decided.",
    review_no_log_entry: "A stored review has no entry in the audit log.",
    review_missing: "The log holds a review, and the database no longer does.",
  },
  checkpointTitle: "Latest public checkpoint",
  checkpointLine: (seq: number, when: string): string =>
    `Checkpoint covers entries 1 to ${seq}, signed ${when}.`,
  checkpointHead: (fingerprint: string): string => `Head ${fingerprint}`,
  checkpointCount: (count: number): string =>
    `${count} ${count === 1 ? "checkpoint" : "checkpoints"} signed so far.`,
  checkpointNone: "The server has signed no checkpoint yet.",
  checkpointNote:
    "Observer phones keep each checkpoint they see, so a rewritten log conflicts with a phone somewhere.",
  downloadCheckpoint: "Download checkpoint",
  signCheckpoint: "Sign a checkpoint now",
  signingCheckpoint: "Signing…",
  checkpointSigned: (seq: number): string =>
    `Checkpoint signed for entries 1 to ${seq}.`,
  checkpointNothingNew: "Nothing new to sign since the last checkpoint.",
  checkpointSignFailed:
    "The server did not sign the checkpoint. Check the connection and try again.",
  recentTitle: "Recent log entries",
  recentEmpty: "The log has no entries yet.",
  eventLabels: {
    "device.enrolled": "Device enrolled",
    "device.revoked": "Device revoked",
    "report.received": "Report received",
    "ai.output_attached": "AI output attached",
    "checkpoint.signed": "Checkpoint signed",
    "tamper_check.failed": "Tamper check failed",
    "review.confirmed": "Report confirmed",
    "review.corrected": "Report corrected",
    "review.merged": "Report merged",
    "review.rejected": "Report rejected",
    "audio.deleted": "Audio deleted after review",
    "export.created": "Export made",
  } as Readonly<Record<string, string>>,
  pillIntact: (ago: string, entries: number): string =>
    `Log intact · checked ${ago} · ${entries} ${entries === 1 ? "entry" : "entries"}`,
  pillAlert: "Integrity alert",
  pillNotChecked: "Not checked yet",
  agoJustNow: "seconds ago",
  agoMinutes: (n: number): string =>
    `${n} ${n === 1 ? "minute" : "minutes"} ago`,
  agoHours: (n: number): string => `${n} ${n === 1 ? "hour" : "hours"} ago`,
  todayAt: (time: string): string => `today at ${time}`,

  // --- Queue (prompt 06) ---
  queueSubtitle: (waiting: number, reviewed: number): string =>
    `${waiting} waiting · ${reviewed} reviewed · ranked by severity, confidence and linked reports`,
  tabWaiting: (n: number): string => `Waiting ${n}`,
  tabManual: (n: number): string => `Manual review ${n}`,
  tabReviewed: (n: number): string => `Reviewed ${n}`,
  viewsLabel: "Which reports",
  filtersLabel: "Filters",
  filterState: "State",
  filterLga: "LGA",
  filterCategory: "Category",
  filterStatus: "Status",
  filterLanguage: "Language",
  filterAll: "All",
  clearFilters: "Clear filters",
  emptyWaiting:
    "Nothing is waiting. New reports appear here within a few seconds.",
  emptyManual: "No report needs a manual read right now.",
  emptyReviewed: "No coordinator has reviewed a report yet.",
  emptyFiltered: "No report matches these filters.",
  queueFooter:
    "English text shown is a machine translation. Open a report to hear the audio and read the original.",
  linkedChip: (n: number): string =>
    `${n} linked ${n === 1 ? "report" : "reports"}`,
  shownOf: (shown: number, total: number): string =>
    `Showing the first ${shown} of ${total}. Narrow the filters to see the rest.`,
  statusLabels: {
    received: "With the AI",
    in_review: "Not reviewed",
    confirmed: "Confirmed",
    corrected: "Corrected",
    merged: "Merged",
    rejected: "Rejected",
  },
  exportButton: "Export reviewed",

  // --- Export dialog ---
  exportTitle: "Export reviewed reports",
  exportCount: (n: number): string =>
    `${n} reviewed ${n === 1 ? "report" : "reports"} in this export. Each row carries its review status.`,
  exportFormat: "Format",
  exportCsv: "CSV, for a spreadsheet",
  exportJson: "JSON, for a program",
  exportNames: "Personal names",
  exportMasked: "Masked as [name]",
  exportUnmasked: "Unmasked (admin only)",
  exportMaskNote:
    "Masking catches a name after a title such as Chief or Alhaji. It misses others. Read the text before you share it.",
  exportUnmaskedWarn:
    "An unmasked export can name people. Keep it inside the observer group. The log records that you made it.",
  exportAudit:
    "Each export writes an entry in the audit log and carries the newest checkpoint. It holds no device id and no reviewer.",
  exportGo: "Download",
  exportWorking: "Preparing…",
  exportFailed: "The export did not download. Try again.",
  exportDone: (n: number): string =>
    `Downloaded ${n} ${n === 1 ? "report" : "reports"}.`,
  exportNone: "Nothing to export yet: no coordinator has reviewed a report.",
  close: "Close",

  // --- Review desk ---
  backToQueue: "Queue",
  reportFrom: (puId: string): string => `Report from ${puId}`,
  positionOf: (at: number, total: number): string => `${at} of ${total}`,
  nextReport: "Next report",
  reportLoading: "Loading the report…",
  reportMissing: "This report does not exist.",
  reportLoadFailed: "The report did not load.",
  audioTitle: "Audio",
  audioPlayer: "Recording of the report",
  audioSpeed: (rate: string): string => `Playback speed ${rate}`,
  audioRetention: (hours: number): string =>
    hours === 0
      ? "The audio is deleted soon after your decision. Its fingerprint stays in the log."
      : `The audio is deleted ${hours} ${hours === 1 ? "hour" : "hours"} after your decision. Its fingerprint stays in the log.`,
  audioDeleted: "Audio deleted after review",
  audioDeletedNote:
    "The recording is gone from the server. Its fingerprint stays in the signed report and in the log.",
  saidTitle: "What the observer said",
  saidTranscribed: (language: string): string => `${language}, as transcribed`,
  saidTyped: (language: string): string => `${language}, as typed`,
  englishTitle: "In English",
  englishMachine: "machine translation",
  englishHuman: "corrected by a coordinator",
  englishNone:
    "No machine translation. If the report is in English, the original is the text.",
  englishNote:
    "Exports mask personal names. Check the audio when the wording matters.",
  machineSaid: "The machine translation read:",
  linkedTitle: (n: number, minutes: number): string =>
    `${n} other ${n === 1 ? "report" : "reports"} from this unit within ${minutes} minutes`,
  linkedRule: (minutes: number): string =>
    `Linked by rule: same unit, same category, within ${minutes} minutes. A link is a hint and proves nothing by itself.`,
  aiTitle: "AI suggestion",
  aiNoSuggestion: "No suggestion",
  aiNoSuggestionBody:
    "The AI gave no confident suggestion. Read the report and choose a category and a severity.",
  aiPendingBody: "The AI is still working on this report. You can decide now.",
  aiPendingDecided:
    "The AI is still working on this report. Its suggestion will show beside your decision.",
  reasonPrefix: "Reason:",
  decisionTitle: "Your decision",
  decisionChange: "Change this decision",
  categoryLabel: "Category",
  categoryChoose: "Choose a category",
  severityLabel: "Severity",
  fixEnglish: "Fix the English text",
  fixEnglishLabel: "English text, corrected",
  fixEnglishHint:
    "The server stores your text beside the machine translation. Neither replaces the original.",
  confirm: "Confirm",
  saveCorrection: "Save correction",
  merge: "Merge",
  rejectWithReason: "Reject with a reason",
  shortcutsHint: "Keys: C confirm, E save correction, M merge, R reject.",
  decisionNote:
    "Reports stay on record. Reject needs a reason, and the observer sees which kind.",
  confirmNeedsSuggestion:
    "Nothing to confirm. Choose a category and a severity, then save a correction.",
  confirmChanged: "You changed the suggestion. Save it as a correction.",
  correctionNeedsChange: "Nothing differs from the AI suggestion. Use Confirm.",
  chooseBoth: "Choose a category and a severity first.",
  saving: "Saving…",
  saved: {
    confirm: "Saved. The report is confirmed.",
    correct: "Saved. Your correction is on record beside the AI suggestion.",
    merge: "Saved. The two reports are joined. Both stay on record.",
    reject: "Saved. The report stays on record, marked rejected.",
  },
  reviewConflict:
    "Someone else reviewed this report a moment ago. You now see their decision. Decide again if you disagree.",
  reviewFailed: "The server did not save the decision. Try again.",
  reviewedTitle: "Decision",
  reviewedBy: (who: string, when: string): string => `by ${who}, ${when}`,
  historyTitle: "Earlier decisions",
  actionLabels: {
    confirm: "Confirmed",
    correct: "Corrected",
    merge: "Merged",
    reject: "Rejected",
  },
  decisionLine: (category: string, severity: number): string =>
    `${category}, severity ${severity}`,
  aiHad: (category: string, severity: number): string =>
    `AI suggested ${category}, severity ${severity}`,
  aiHadNone: "The AI had no suggestion",
  mergedWith: (when: string): string =>
    `Same incident as the report captured ${when}`,
  rejectedBecause: (reason: string): string => `Reason: ${reason}`,
  noteLine: (note: string): string => `Coordinator's note: ${note}`,

  // --- Reject dialog ---
  rejectTitle: "Reject this report",
  rejectBody:
    "The report stays on record, marked rejected. The observer sees the kind of reason and none of your words.",
  rejectReasonLegend: "Reason",
  rejectNote: "A few words for the record",
  rejectNoteOptional: "A few words for the record (optional)",
  rejectNoteNeeded: "Say in a few words why.",
  rejectConfirm: "Reject report",

  // --- Merge dialog ---
  mergeTitle: "Merge with another report",
  mergeBody:
    "Choose the report that describes the same incident. Both reports stay on record.",
  mergeLegend: "Reports from this polling unit",
  mergeNone: "No other report from this polling unit to merge with.",
  mergeLinked: "linked by rule",
  mergeConfirm: "Merge reports",

  // --- Signature banner ---
  sigValid: "Signature valid.",
  sigValidBody: (seq: number | null): string =>
    seq === null
      ? "Stored record matches the signed original."
      : `Log entry #${seq}. Stored record matches the signed original.`,
  sigUnchecked: "Not checked yet.",
  sigUncheckedBody:
    "This report arrived after the last tamper check. The next check covers it.",
  sigFailed: "This record no longer matches what the observer signed.",
  sigFailedBody:
    "The last tamper check flagged it. Compare the two on the Integrity page before you decide.",
  sigOpenIntegrity: "Open Integrity",
} as const;
