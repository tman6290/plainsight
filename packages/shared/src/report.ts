import { z } from "zod";
import { languageCodeSchema } from "./lists.js";
import { UUID_V7_PATTERN } from "./uuid.js";

// Signed report payload, v1 (docs/ARCHITECTURE.md, section 3.2).
// The shape is part of the trust layer. Do not change it without Tofa's
// go-ahead and a decisions-log entry.

export const MAX_TEXT_CHARS = 2000;
export const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
export const MAX_RECORDING_SECONDS = 120;
export const MAX_PAYLOAD_JSON_BYTES = 64 * 1024;

export const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/;
export const PU_ID_PATTERN = /^SIM-\d{5}$/;

/** `audio/webm` or `audio/mp4`, with an optional parameter such as `;codecs=opus`. */
export const AUDIO_MIME_PATTERN =
  /^audio\/(webm|mp4)(;\s?codecs=[A-Za-z0-9.,_ "-]{1,60})?$/;

export type AudioContainer = "webm" | "mp4";

export function audioContainerOf(mime: string): AudioContainer | null {
  const match = AUDIO_MIME_PATTERN.exec(mime);
  return match ? (match[1] as AudioContainer) : null;
}

export const inputModeSchema = z.enum(["voice", "text"]);
export type InputMode = z.infer<typeof inputModeSchema>;

const sha256HexSchema = z.string().regex(SHA256_HEX_PATTERN);

export const reportPayloadV1Schema = z
  .strictObject({
    v: z.literal(1),
    report_id: z
      .string()
      .regex(UUID_V7_PATTERN, "report_id must be a lower-case UUIDv7"),
    // The enrolled device that signs this payload. The signature travels
    // beside the payload, never inside it.
    device_id: sha256HexSchema,
    pu_id: z.string().regex(PU_ID_PATTERN),
    // UTC, with the trailing Z, to the millisecond at most.
    captured_at: z.iso.datetime().regex(/:\d{2}(\.\d{1,3})?Z$/),
    input_mode: inputModeSchema,
    language_hint: languageCodeSchema.nullable(),
    text: z.string().min(1).max(MAX_TEXT_CHARS).nullable(),
    audio_sha256: sha256HexSchema.nullable(),
    audio_mime: z.string().regex(AUDIO_MIME_PATTERN).nullable(),
  })
  .superRefine((payload, ctx) => {
    const hasHash = payload.audio_sha256 !== null;
    const hasMime = payload.audio_mime !== null;
    if (hasHash !== hasMime) {
      ctx.addIssue({
        code: "custom",
        path: ["audio_mime"],
        message: "audio_sha256 and audio_mime go together",
      });
    }
    if (payload.input_mode === "voice" && !hasHash) {
      ctx.addIssue({
        code: "custom",
        path: ["audio_sha256"],
        message: "a voice report carries an audio hash",
      });
    }
    if (payload.input_mode === "text") {
      if (hasHash || hasMime) {
        ctx.addIssue({
          code: "custom",
          path: ["audio_sha256"],
          message: "a typed report carries no audio",
        });
      }
      if (payload.text === null || payload.text.trim().length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["text"],
          message: "a typed report carries text",
        });
      }
    }
  });

export type ReportPayloadV1 = z.infer<typeof reportPayloadV1Schema>;
