import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import type { Pool } from "pg";
import {
  CSRF_HEADER,
  MAX_PAYLOAD_JSON_BYTES,
  SIGNED_REQUEST_HEADERS,
} from "@plainsight/shared";
import type { Config } from "./config.js";
import { errorHandler, notFoundHandler } from "./http/errors.js";
import { requestLog, type Logger } from "./log.js";
import { deskRoutes } from "./routes/desk.js";
import { deviceRoutes } from "./routes/devices.js";
import { pollingUnitRoutes } from "./routes/pollingUnits.js";
import { reportRoutes } from "./routes/reports.js";
import { sessionRoutes } from "./routes/session.js";
import { trustRoutes } from "./routes/trust.js";
import {
  createAudioStore,
  ffprobeDuration,
  type DurationProbe,
} from "./services/audio.js";
import { createNonceStore } from "./services/deviceRequests.js";
import { createDeviceService } from "./services/devices.js";
import { enqueueAiJob } from "./services/jobs.js";
import { createWindowLimiter } from "./services/limits.js";
import { logAndReceipt } from "./services/receipts.js";
import { createReportService, type ReportHooks } from "./services/reports.js";
import type { ServerSigningKey } from "./services/serverKey.js";
import {
  createSessionGuards,
  createSessionService,
} from "./services/sessions.js";
import {
  createIntegrityService,
  type IntegrityService,
} from "./services/tamper.js";

export interface AppDeps {
  config: Config;
  pool: Pool;
  logger: Logger;
  /** Signs receipts and checkpoints. Its public key must be registered. */
  serverKey: ServerSigningKey;
  /** The tamper check. The server passes its own, so its schedule shares it. */
  integrity?: IntegrityService;
  hooks?: ReportHooks;
  durationProbe?: DurationProbe;
}

export function createApp({
  config,
  pool,
  logger,
  serverKey,
  integrity,
  hooks,
  durationProbe,
}: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");
  // No `trust proxy`: the API reads no client address at all.

  app.use(
    helmet({
      // The API serves JSON and audio, never a page.
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
      },
      referrerPolicy: { policy: "no-referrer" },
      crossOriginOpenerPolicy: { policy: "same-origin" },
      // The dashboard on another localhost port may play audio in development.
      crossOriginResourcePolicy: { policy: "same-site" },
    }),
  );
  app.use(
    cors({
      origin: config.corsOrigins,
      methods: ["GET", "POST", "DELETE"],
      allowedHeaders: [
        "Content-Type",
        "If-None-Match",
        CSRF_HEADER,
        ...Object.values(SIGNED_REQUEST_HEADERS),
      ],
      exposedHeaders: ["ETag", "Content-Disposition", "X-Export-Count"],
      maxAge: 600,
    }),
  );
  if (config.logRequests) app.use(requestLog(logger));
  app.use(express.json({ limit: MAX_PAYLOAD_JSON_BYTES }));

  const audioStore = createAudioStore(
    config.audioDir,
    durationProbe ?? ffprobeDuration(config.ffprobePath),
  );
  const devices = createDeviceService({
    pool,
    inviteTtlHours: config.inviteTtlHours,
    enrolments: createWindowLimiter(config.enrolmentsPerMinute),
    reportsPerDevice: createWindowLimiter(config.deviceReportsPerMinute),
  });
  const sessions = createSessionService(pool, config.signInsPerMinute);
  // Two auth schemes that never mix (S3.8): a device signature opens the
  // observer routes, a coordinator session opens the dashboard routes.
  const guards = createSessionGuards(sessions, config.corsOrigins);
  const reports = createReportService(pool, audioStore, {
    // Enrolled device, live key, good signature: checked before anything is stored (S4.1).
    verify: async (submission) => {
      await devices.verifySubmission(submission);
      await hooks?.verify?.(submission);
    },
    // One AI job, one audit entry and one signed receipt per new report, in
    // the transaction that stores the report (S4.4).
    afterInsert: async (client, report, submission) => {
      await enqueueAiJob(client, report.report_id);
      await logAndReceipt(client, serverKey, report, submission.signature);
      await hooks?.afterInsert?.(client, report, submission);
    },
  });

  const v1 = express.Router();
  v1.get("/health", (_req, res) => {
    res.json({ status: "ok", version: config.version });
  });
  v1.use(pollingUnitRoutes(pool));
  v1.use(sessionRoutes(sessions, guards));
  v1.use(deviceRoutes(devices, guards, config.inviteTtlHours));
  // The desk first: its /reports/status must not be read as a report id.
  v1.use(
    deskRoutes({
      config,
      pool,
      guards,
      deviceRequests: {
        pool,
        nonces: createNonceStore(),
        reads: createWindowLimiter(config.deviceStatusReadsPerMinute),
      },
    }),
  );
  v1.use(reportRoutes(config, reports, guards, pool));
  v1.use(
    trustRoutes({
      config,
      pool,
      serverKey,
      integrity: integrity ?? createIntegrityService({ pool, logger }),
      guards,
      publicReads: createWindowLimiter(config.publicReadsPerMinute),
    }),
  );
  app.use("/v1", v1);

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
