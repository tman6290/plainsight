import { createHash } from "node:crypto";
import { Router } from "express";
import type { Pool } from "pg";
import {
  exportRequestSchema,
  queueQuerySchema,
  REPORT_STATUS_PATH,
  reportIdParamSchema,
  reviewRequestSchema,
  type DeviceStatusList,
  type ExportFile,
} from "@plainsight/shared";
import type { Config } from "../config.js";
import { HttpError } from "../http/errors.js";
import { appendAudit, inTransaction } from "../services/audit.js";
import { latestCheckpoint } from "../services/checkpoints.js";
import {
  detailOf,
  deviceStatuses,
  exportRowsOf,
  loadDesk,
  queueOf,
} from "../services/desk.js";
import {
  verifyDeviceRequest,
  type DeviceRequestDeps,
} from "../services/deviceRequests.js";
import {
  EXPORT_NOTE,
  toExportCsv,
  toExportJson,
} from "../services/exportFormat.js";
import { maskNames } from "../services/masking.js";
import { recordReview } from "../services/reviews.js";
import { sessionOf, type SessionGuards } from "../services/sessions.js";

// The review desk (prompt 06): the ranked queue, one report in full, the four
// review actions, the export, and the one route a phone reads its reports'
// status from. There is no route that deletes a report (red line 7).

export function deskRoutes(deps: {
  config: Config;
  pool: Pool;
  guards: SessionGuards;
  deviceRequests: DeviceRequestDeps;
}): Router {
  const { config, pool, guards, deviceRequests } = deps;
  const router = Router();
  const windowMinutes = config.corroborationWindowMinutes;

  // For the phone (S3.9, S3.10): the status of this device's own reports.
  // Ids, a status and a reason code. No text, no note, no other device.
  // Declared before /reports/:id so "status" is never read as a report id.
  router.get("/reports/status", (req, res, next) => {
    void (async () => {
      const deviceId = await verifyDeviceRequest(
        deviceRequests,
        req,
        REPORT_STATUS_PATH,
      );
      const body: DeviceStatusList = {
        reports: await deviceStatuses(pool, deviceId),
      };
      res.set("Cache-Control", "no-store").json(body);
    })().catch(next);
  });

  router.get("/reports", guards.session, (req, res, next) => {
    void (async () => {
      const query = queueQuerySchema.safeParse(req.query);
      if (!query.success) {
        throw new HttpError(
          400,
          "invalid_request",
          "The queue takes page, page_size, view, state, lga, category, status and language.",
        );
      }
      const desk = await loadDesk(pool, windowMinutes);
      res
        .set("Cache-Control", "no-store")
        .json(queueOf(desk, query.data, windowMinutes));
    })().catch(next);
  });

  router.get("/reports/:id", guards.session, (req, res, next) => {
    void (async () => {
      const params = reportIdParamSchema.safeParse(req.params);
      if (!params.success)
        throw new HttpError(404, "not_found", "No such report.");
      const desk = await loadDesk(pool, windowMinutes);
      const detail = await detailOf(pool, desk, params.data.id, {
        retentionHours: config.audioRetentionHours,
        windowMinutes,
      });
      if (!detail) throw new HttpError(404, "not_found", "No such report.");
      res.set("Cache-Control", "no-store").json(detail);
    })().catch(next);
  });

  // Confirm, correct, merge or reject. One review row and one audit entry,
  // in one transaction. A coordinator asks; the software decides nothing.
  router.post(
    "/reports/:id/reviews",
    guards.session,
    ...guards.csrf,
    (req, res, next) => {
      void (async () => {
        const params = reportIdParamSchema.safeParse(req.params);
        if (!params.success)
          throw new HttpError(404, "not_found", "No such report.");
        const body = reviewRequestSchema.safeParse(req.body);
        if (!body.success) {
          throw new HttpError(
            400,
            "invalid_request",
            "The review needs an action and the fields that action takes.",
          );
        }
        const session = sessionOf(res);
        const review = await recordReview(pool, params.data.id, body.data, {
          coordinatorId: session.coordinatorId,
          username: session.username,
        });
        res.status(201).json({ review });
      })().catch(next);
    },
  );

  // An export of reviewed reports. POST, because each export writes an audit
  // entry. Names are masked unless an admin asks otherwise (S5.5).
  router.post("/exports", guards.session, ...guards.csrf, (req, res, next) => {
    void (async () => {
      const body = exportRequestSchema.safeParse(req.body);
      if (!body.success) {
        throw new HttpError(
          400,
          "invalid_request",
          "An export needs a format, csv or json, and may set masked.",
        );
      }
      const session = sessionOf(res);
      const { format, masked } = body.data;
      if (!masked && session.role !== "admin") {
        throw new HttpError(
          403,
          "admin_only",
          "An export with names unmasked needs an admin.",
        );
      }
      const desk = await loadDesk(pool, windowMinutes);
      const exportedAt = new Date();
      const file: ExportFile = {
        exported_at: exportedAt.toISOString(),
        names_masked: masked,
        note: EXPORT_NOTE,
        checkpoint: await latestCheckpoint(pool),
        reports: exportRowsOf(desk, (text) =>
          masked ? maskNames(text).text : text,
        ),
      };
      const text = format === "csv" ? toExportCsv(file) : toExportJson(file);
      const sha256 = createHash("sha256").update(text, "utf8").digest("hex");
      // The log records that an export left, by whom and of what size, and
      // the hash of the file. No row of the file enters the log.
      await inTransaction(pool, (client) =>
        appendAudit(
          client,
          {
            eventType: "export.created",
            subjectId: sha256,
            payload: {
              format,
              masked,
              report_count: file.reports.length,
              exported_by: Number(session.coordinatorId),
              checkpoint_seq: file.checkpoint?.checkpoint.seq ?? null,
              exported_at: file.exported_at,
            },
          },
          () => exportedAt,
        ),
      );
      const stamp = file.exported_at.replace(/[-:]/g, "").slice(0, 15);
      res
        .set("Cache-Control", "no-store")
        .set("X-Content-Type-Options", "nosniff")
        .set("X-Export-Sha256", sha256)
        .set("X-Export-Count", String(file.reports.length))
        .attachment(`plainsight-reviewed-${stamp}Z.${format}`)
        .type(format === "csv" ? "text/csv" : "application/json")
        .send(text);
    })().catch(next);
  });

  return router;
}
