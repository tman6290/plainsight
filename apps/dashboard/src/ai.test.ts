import { describe, expect, it } from "vitest";
import type { ReportAi, QueueItem } from "@plainsight/shared";
import { aiView, modelLines, originalText } from "./ai.js";

const MODEL = { model_id: "org/model", model_version: "0123456789abcdef0123" };

function report(
  ai: ReportAi | null,
  overrides: Partial<QueueItem> = {},
): QueueItem {
  return {
    report_id: "0199f0c0-0000-7000-8000-000000000001",
    pu_id: "SIM-00129",
    state: "Plateau",
    lga: "Plateau LGA-3",
    ward: "Ward 2",
    captured_at: "2026-12-03T09:15:00.000Z",
    received_at: "2026-12-03T09:16:00.000Z",
    input_mode: "voice",
    language_hint: "ha",
    text: null,
    has_audio: true,
    audio_mime: "audio/webm",
    language: "ha",
    audio_deleted: false,
    status: "received",
    ai,
    review: null,
    category: null,
    severity: null,
    linked_count: 0,
    rank_reason: "",
    ...overrides,
  };
}

const suggested: ReportAi = {
  state: "succeeded",
  transcript: { text: "na'urar ta daina aiki", language: "ha", ...MODEL },
  translation_en: { text: "The machine stopped working.", ...MODEL },
  triage: {
    category: "equipment_failure",
    severity: 3,
    confidence: 0.914,
    reason: "Reads like equipment failure.",
    abstained: false,
    ...MODEL,
  },
};

describe("aiView", () => {
  it("shows the category label, confidence and severity for a suggestion", () => {
    expect(aiView(report(suggested))).toEqual({
      kind: "suggested",
      severity: 3,
      severityLabel: "Severity 3, serious",
      summary: "Equipment failure · 91%",
      needsManualReview: false,
    });
  });

  it("shows no suggestion and asks for manual review when the AI abstained", () => {
    const triage = suggested.triage;
    if (!triage) throw new Error("fixture");
    const view = aiView(
      report({
        ...suggested,
        triage: {
          ...triage,
          category: null,
          severity: null,
          confidence: 0.31,
          abstained: true,
        },
      }),
    );
    expect(view).toMatchObject({
      kind: "abstained",
      severity: null,
      summary: "Nothing. Low confidence.",
      needsManualReview: true,
    });
  });

  it("shows a failed job and asks for manual review", () => {
    const view = aiView(
      report({
        state: "failed",
        transcript: null,
        translation_en: null,
        triage: null,
      }),
    );
    expect(view.kind).toBe("failed");
    expect(view.needsManualReview).toBe(true);
    expect(view.severity).toBeNull();
  });

  it("shows a waiting job as working, with no suggestion", () => {
    for (const state of ["queued", "running"] as const) {
      const view = aiView(
        report({ state, transcript: null, translation_en: null, triage: null }),
      );
      expect(view.kind).toBe("working");
      expect(view.severity).toBeNull();
    }
  });

  it("handles a report with no AI job", () => {
    expect(aiView(report(null)).kind).toBe("none");
  });
});

describe("originalText", () => {
  it("prefers the typed text", () => {
    expect(
      originalText(report(suggested, { input_mode: "text", text: "Typed." })),
    ).toEqual({ text: "Typed.", muted: false });
  });

  it("shows the transcript for a voice report", () => {
    expect(originalText(report(suggested))).toEqual({
      text: "na'urar ta daina aiki",
      muted: false,
    });
  });

  it("says the transcript is unclear when it came back empty", () => {
    const transcript = suggested.transcript;
    if (!transcript) throw new Error("fixture");
    expect(
      originalText(
        report({ ...suggested, transcript: { ...transcript, text: " " } }),
      ),
    ).toEqual({
      text: "Transcript unclear. Listen to the audio.",
      muted: true,
    });
  });

  it("says a voice report is not transcribed yet while the job waits", () => {
    expect(originalText(report(null)).text).toBe(
      "Voice report. Not transcribed yet.",
    );
  });
});

describe("modelLines", () => {
  it("names each model with a short version", () => {
    expect(modelLines(report(suggested))).toEqual([
      "Speech: org/model @ 0123456789ab",
      "Translation: org/model @ 0123456789ab",
      "Triage: org/model @ 0123456789ab",
    ]);
  });
});
