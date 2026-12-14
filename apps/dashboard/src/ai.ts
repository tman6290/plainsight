import { CATEGORIES, SEVERITY_SCALE, type QueueItem } from "@plainsight/shared";
import { messages } from "./messages.js";

// What a queue row says about the AI's work on a report. Each value here is a
// suggestion. The row labels it so, and a coordinator decides.

export type AiKind =
  | "none" // no AI job for this report
  | "working" // queued or running
  | "failed" // the job gave up
  | "abstained" // low confidence or no fit: needs manual review
  | "suggested";

export interface AiView {
  kind: AiKind;
  /** 0 to 4, or null when there is no suggestion. */
  severity: number | null;
  severityLabel: string;
  /** The line under "AI suggests". */
  summary: string;
  needsManualReview: boolean;
}

export function categoryLabel(id: string): string {
  return CATEGORIES.find((category) => category.id === id)?.label ?? id;
}

export function percent(confidence: number): string {
  return `${Math.round(confidence * 100)}%`;
}

export function aiView(report: QueueItem): AiView {
  const blank = {
    severity: null,
    severityLabel: messages.severityNone,
  };
  const ai = report.ai;
  if (!ai) {
    return {
      kind: "none",
      ...blank,
      summary: messages.aiNone,
      needsManualReview: false,
    };
  }
  if (ai.state === "failed") {
    return {
      kind: "failed",
      ...blank,
      summary: messages.aiFailed,
      needsManualReview: true,
    };
  }
  const triage = ai.triage;
  if (ai.state !== "succeeded" || !triage) {
    return {
      kind: "working",
      ...blank,
      summary: messages.aiWorking,
      needsManualReview: false,
    };
  }
  if (
    triage.abstained ||
    triage.category === null ||
    triage.severity === null
  ) {
    return {
      kind: "abstained",
      ...blank,
      summary: messages.aiAbstained,
      needsManualReview: true,
    };
  }
  const level = SEVERITY_SCALE.find((item) => item.level === triage.severity);
  return {
    kind: "suggested",
    severity: triage.severity,
    severityLabel: messages.severity(
      triage.severity,
      level?.label.toLowerCase() ?? "",
    ),
    summary: `${categoryLabel(triage.category)} · ${percent(triage.confidence)}`,
    needsManualReview: false,
  };
}

/** The words a person said or typed, in their language. Null when there are none yet. */
export function originalText(report: QueueItem): {
  text: string;
  muted: boolean;
} {
  if (report.text !== null && report.text.trim() !== "") {
    return { text: report.text, muted: false };
  }
  if (report.input_mode !== "voice") {
    return { text: messages.noText, muted: true };
  }
  const transcript = report.ai?.transcript;
  if (transcript && transcript.text.trim() !== "") {
    return { text: transcript.text, muted: false };
  }
  if (transcript || report.ai?.state === "failed") {
    return { text: messages.transcriptUnclear, muted: true };
  }
  return { text: messages.voiceNotTranscribed, muted: true };
}

/** "Speech: id@version · Translation: … · Triage: …" for the hover text and the details line. */
export function modelLines(report: QueueItem): string[] {
  const ai = report.ai;
  if (!ai) return [];
  const short = (version: string): string => version.slice(0, 12);
  const lines: string[] = [];
  if (ai.transcript)
    lines.push(
      messages.modelSpeech(
        ai.transcript.model_id,
        short(ai.transcript.model_version),
      ),
    );
  if (ai.translation_en)
    lines.push(
      messages.modelTranslation(
        ai.translation_en.model_id,
        short(ai.translation_en.model_version),
      ),
    );
  if (ai.triage)
    lines.push(
      messages.modelTriage(ai.triage.model_id, short(ai.triage.model_version)),
    );
  return lines;
}
