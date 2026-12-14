import { Router, type RequestHandler } from "express";
import type { Pool } from "pg";
import multer from "multer";
import { z } from "zod";
import {
  MAX_AUDIO_BYTES,
  MAX_PAYLOAD_JSON_BYTES,
  reportIdParamSchema,
  type ReportAck,
} from "@plainsight/shared";
import type { Config } from "../config.js";
import type { SessionGuards } from "../services/sessions.js";
import { HttpError } from "../http/errors.js";
import { findReceipt } from "../services/receipts.js";
import type { ReportService } from "../services/reports.js";

const formSchema = z.strictObject({
  payload: z.string().min(2),
  signature: z.string().min(1).max(200),
});

/** A fixed-window cap on uploads for the whole API. It reads no client address (S3.5, S5.1). */
function uploadCap(perMinute: number): RequestHandler {
  let windowStart = 0;
  let count = 0;
  return (_req, _res, next) => {
    const now = Date.now();
    if (now - windowStart >= 60_000) {
      windowStart = now;
      count = 0;
    }
    count += 1;
    if (count > perMinute) {
      next(
        new HttpError(
          429,
          "rate_limited",
          "Too many reports at once. Try again in a minute.",
        ),
      );
      return;
    }
    next();
  };
}

export function reportRoutes(
  config: Config,
  reports: ReportService,
  guards: SessionGuards,
  pool: Pool,
): Router {
  const router = Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_AUDIO_BYTES,
      files: 1,
      fields: 2,
      fieldSize: MAX_PAYLOAD_JSON_BYTES,
      parts: 3,
    },
  }).single("audio");

  router.post(
    "/reports",
    uploadCap(config.reportsPerMinute),
    (req, res, next) => {
      if (!req.is("multipart/form-data")) {
        next(
          new HttpError(
            415,
            "unsupported_media_type",
            "Send the report as multipart/form-data.",
          ),
        );
        return;
      }
      upload(req, res, (uploadError: unknown) => {
        if (uploadError) {
          next(uploadError);
          return;
        }
        void (async () => {
          const form = formSchema.safeParse(req.body);
          if (!form.success) {
            throw new HttpError(
              400,
              "invalid_request",
              "The form needs a payload field and a signature field.",
            );
          }
          let payload: unknown;
          try {
            payload = JSON.parse(form.data.payload);
          } catch {
            throw new HttpError(
              400,
              "invalid_json",
              "The payload field is not valid JSON.",
            );
          }
          const audio = req.file ? new Uint8Array(req.file.buffer) : null;
          const result = await reports.submit(
            payload,
            form.data.signature,
            audio,
          );
          // The receipt was stored with the report, so a repeated upload
          // reads the same one back (S4.2).
          const signed = await findReceipt(pool, result.report.report_id);
          if (!signed) throw new Error("a stored report has no receipt");
          const body: ReportAck = {
            report: result.report,
            receipt: signed.receipt,
            signature: signed.signature,
          };
          res.status(result.created ? 201 : 200).json(body);
        })().catch(next);
      });
    },
  );

  router.get("/reports/:id/audio", guards.session, (req, res, next) => {
    void (async () => {
      const params = reportIdParamSchema.safeParse(req.params);
      if (!params.success)
        throw new HttpError(404, "not_found", "No such report.");
      const audio = await reports.audioFor(params.data.id);
      if (!audio)
        throw new HttpError(404, "not_found", "This report has no audio.");
      res.type(audio.mime);
      res.sendFile(
        audio.fileName,
        {
          root: config.audioDir,
          dotfiles: "deny",
          cacheControl: false,
          headers: { "Cache-Control": "no-store" },
        },
        (sendError: unknown) => {
          if (!sendError || res.headersSent) return;
          next(new HttpError(404, "not_found", "This report has no audio."));
        },
      );
    })().catch(next);
  });

  return router;
}
