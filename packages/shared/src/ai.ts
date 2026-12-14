import { z } from "zod";
import { isCategoryId, languageCodeSchema } from "./lists.js";

// What the AI service returns from POST /v1/process, and what the dashboard
// reads back. Each value is a suggestion. A coordinator decides.

const modelRef = {
  model_id: z.string().min(1).max(200),
  model_version: z.string().min(1).max(200),
};

export const MAX_AI_TEXT_CHARS = 8000;
export const MAX_AI_REASON_CHARS = 300;

export const aiTranscriptSchema = z.object({
  text: z.string().max(MAX_AI_TEXT_CHARS),
  language: languageCodeSchema,
  ...modelRef,
});
export type AiTranscript = z.infer<typeof aiTranscriptSchema>;

export const aiTranslationSchema = z.object({
  text: z.string().max(MAX_AI_TEXT_CHARS),
  ...modelRef,
});
export type AiTranslation = z.infer<typeof aiTranslationSchema>;

export const aiTriageSchema = z.object({
  category: z.string().nullable(),
  severity: z.number().int().min(0).max(4).nullable(),
  confidence: z.number().min(0).max(1),
  reason: z.string().max(MAX_AI_REASON_CHARS),
  abstained: z.boolean(),
  ...modelRef,
});
export type AiTriage = z.infer<typeof aiTriageSchema>;

export const aiProcessResultSchema = z.object({
  transcript: aiTranscriptSchema.nullable(),
  translation_en: aiTranslationSchema.nullable(),
  triage: aiTriageSchema,
  timings_ms: z.record(z.string(), z.number().min(0)),
});
export type AiProcessResult = z.infer<typeof aiProcessResultSchema>;

/**
 * The API's own check on a triage result (S6.3). A category outside
 * categories.json, a missing severity or an abstention flag all end the same
 * way: no suggestion.
 */
export function checkedTriage(triage: AiTriage): AiTriage {
  const usable =
    !triage.abstained &&
    triage.category !== null &&
    triage.severity !== null &&
    isCategoryId(triage.category);
  if (usable) return triage;
  return { ...triage, category: null, severity: null, abstained: true };
}

export const jobStateSchema = z.enum([
  "queued",
  "running",
  "succeeded",
  "failed",
]);
export type JobState = z.infer<typeof jobStateSchema>;

/** The AI part of a report row. `state` is the job's; the rest is null until it succeeds. */
export const reportAiSchema = z.object({
  state: jobStateSchema,
  transcript: aiTranscriptSchema.nullable(),
  translation_en: aiTranslationSchema.nullable(),
  triage: aiTriageSchema.nullable(),
});
export type ReportAi = z.infer<typeof reportAiSchema>;
