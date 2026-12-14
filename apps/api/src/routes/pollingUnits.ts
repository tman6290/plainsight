import { createHash } from "node:crypto";
import { Router } from "express";
import type { Pool } from "pg";
import { encodePollingUnits, type PollingUnit } from "@plainsight/shared";

/**
 * The full list as compact JSON with an ETag. The phone downloads it once,
 * revalidates with If-None-Match and filters locally. Reference data only.
 */
export function pollingUnitRoutes(pool: Pool): Router {
  const router = Router();
  let cached: { body: string; etag: string } | null = null;

  async function load(): Promise<{ body: string; etag: string }> {
    if (cached) return cached;
    const result = await pool.query<PollingUnit>(
      `SELECT pu_id, zone, state, lga, ward, settlement, network_coverage
         FROM polling_units ORDER BY pu_id`,
    );
    const body = JSON.stringify(encodePollingUnits(result.rows));
    const etag = `"${createHash("sha256").update(body).digest("hex").slice(0, 32)}"`;
    // An empty table is not cached, so a seed after start shows up.
    const fresh = { body, etag };
    if (result.rows.length > 0) cached = fresh;
    return fresh;
  }

  router.get("/polling-units", (req, res, next) => {
    load()
      .then(({ body, etag }) => {
        res.set("ETag", etag).set("Cache-Control", "no-cache");
        if (req.get("If-None-Match") === etag) {
          res.status(304).end();
          return;
        }
        res.type("application/json").send(body);
      })
      .catch(next);
  });

  return router;
}
