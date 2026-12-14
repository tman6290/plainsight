import { Router, type RequestHandler } from "express";
import type { Pool } from "pg";
import {
  auditEntriesQuerySchema,
  MAX_AUDIT_PAGE,
  type AuditEntries,
  type CheckpointList,
  type IntegrityStatus,
} from "@plainsight/shared";
import type { Config } from "../config.js";
import { HttpError } from "../http/errors.js";
import { readAuditEntries, readRecentAuditEntries } from "../services/audit.js";
import {
  countCheckpoints,
  latestCheckpoint,
  listCheckpoints,
  signCheckpoint,
} from "../services/checkpoints.js";
import type { WindowLimiter } from "../services/limits.js";
import {
  serverKeysAnswer,
  type ServerSigningKey,
} from "../services/serverKey.js";
import type { SessionGuards } from "../services/sessions.js";
import type { IntegrityService } from "../services/tamper.js";

// The trust layer's routes (docs/ARCHITECTURE.md section 3.2).
//
// Public, with no sign-in: the server's public keys, the checkpoints, and log
// entries by position. A phone, or anyone holding a receipt, checks it
// against these and trusts none of them: each hash and signature is
// recomputed on the checker's side. Log entries hold ids and hashes, never
// report text, and a report's entry names no device (S4.9).
//
// For coordinators: the tamper check's result, and a button to run it.

export function trustRoutes(deps: {
  config: Config;
  pool: Pool;
  serverKey: ServerSigningKey;
  integrity: IntegrityService;
  guards: SessionGuards;
  /** A cap on public reads for the whole API. It reads no client address. */
  publicReads: WindowLimiter;
}): Router {
  const { config, pool, serverKey, integrity, guards, publicReads } = deps;
  const router = Router();

  const capped: RequestHandler = (_req, _res, next) => {
    if (!publicReads.take("public")) {
      next(
        new HttpError(
          429,
          "rate_limited",
          "Too many requests at once. Try again in a minute.",
        ),
      );
      return;
    }
    next();
  };

  router.get("/keys", capped, (_req, res, next) => {
    void (async () => {
      res.json(await serverKeysAnswer(pool, serverKey));
    })().catch(next);
  });

  router.get("/checkpoint", capped, (_req, res, next) => {
    void (async () => {
      res
        .set("Cache-Control", "no-store")
        .json({ checkpoint: await latestCheckpoint(pool) });
    })().catch(next);
  });

  router.get("/checkpoints", capped, (_req, res, next) => {
    void (async () => {
      const body: CheckpointList = { checkpoints: await listCheckpoints(pool) };
      res.set("Cache-Control", "no-store").json(body);
    })().catch(next);
  });

  // On an admin's request. The answer is the newest checkpoint either way;
  // `created` is false when the log held nothing new to sign.
  router.post(
    "/checkpoints",
    ...guards.admin,
    ...guards.csrf,
    (_req, res, next) => {
      void (async () => {
        const created = await signCheckpoint(pool, serverKey);
        const checkpoint = created ?? (await latestCheckpoint(pool));
        res
          .status(created ? 201 : 200)
          .json({ created: created !== null, checkpoint });
      })().catch(next);
    },
  );

  router.get("/audit/entries", capped, (req, res, next) => {
    void (async () => {
      const query = auditEntriesQuerySchema.safeParse(req.query);
      if (
        !query.success ||
        query.data.to < query.data.from ||
        query.data.to - query.data.from >= MAX_AUDIT_PAGE
      ) {
        throw new HttpError(
          400,
          "invalid_request",
          `from and to must be log positions, at most ${MAX_AUDIT_PAGE} apart.`,
        );
      }
      const body: AuditEntries = {
        entries: await readAuditEntries(pool, query.data.from, query.data.to),
      };
      res.set("Cache-Control", "no-store").json(body);
    })().catch(next);
  });

  async function status(): Promise<IntegrityStatus> {
    return {
      last: integrity.last(),
      check_interval_minutes: config.tamperCheckIntervalMinutes,
      checkpoint_interval_minutes: config.checkpointIntervalMinutes,
      checkpoint: await latestCheckpoint(pool),
      checkpoint_count: await countCheckpoints(pool),
      recent_entries: await readRecentAuditEntries(pool, 8),
    };
  }

  router.get("/integrity", guards.session, (_req, res, next) => {
    void (async () => {
      res.set("Cache-Control", "no-store").json(await status());
    })().catch(next);
  });

  // Any signed-in coordinator may run the check: it reads, and changes
  // nothing but the log's own record of a failed check.
  router.post(
    "/integrity/check",
    guards.session,
    ...guards.csrf,
    (_req, res, next) => {
      void (async () => {
        await integrity.run();
        res.set("Cache-Control", "no-store").json(await status());
      })().catch(next);
    },
  );

  return router;
}
