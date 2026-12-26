import {
  createHash,
  createPublicKey,
  randomBytes,
  verify,
  type KeyObject,
} from "node:crypto";
import type { Pool } from "pg";
import {
  encodeInviteCode,
  fromBase64Url,
  INVITE_CODE_BYTES,
  utf8Bytes,
  type DeviceInfo,
} from "@plainsight/shared";
import { HttpError } from "../http/errors.js";
import {
  appendAudit,
  auditEvents,
  inTransaction,
  requireDeviceNamer,
} from "./audit.js";
import type { Submission } from "./reports.js";
import type { WindowLimiter } from "./limits.js";

// Invites, device enrolment, revocation and the signature check (S1, S4.1,
// S4.3). A device row holds a public key and timestamps and nothing else.

const sha256Hex = (bytes: Uint8Array | string): string =>
  createHash("sha256").update(bytes).digest("hex");

/** One answer for a bad, used or expired code (S1.7). */
const inviteRefused = (): HttpError =>
  new HttpError(
    403,
    "invite_invalid",
    "This invite does not work. It may be used or expired. Ask your coordinator for a new one.",
  );

/** Parses an ECDSA P-256 public key in SPKI DER form, or returns null. */
export function parsePublicKey(spki: Uint8Array): KeyObject | null {
  try {
    const key = createPublicKey({
      key: Buffer.from(spki),
      format: "der",
      type: "spki",
    });
    if (
      key.asymmetricKeyType !== "ec" ||
      key.asymmetricKeyDetails?.namedCurve !== "prime256v1"
    )
      return null;
    // One key, one encoding, so one device id.
    const again = key.export({ format: "der", type: "spki" });
    return Buffer.compare(again, Buffer.from(spki)) === 0 ? key : null;
  } catch {
    return null;
  }
}

export interface DeviceService {
  /** Mints single-use invites. The codes are returned once and never stored. */
  createInvites(
    coordinatorId: string,
    count: number,
  ): Promise<{ code: string; expires_at: string }[]>;
  /** Spends an invite and stores the device, in one transaction. */
  enrol(
    inviteCode: string,
    publicKey: string,
  ): Promise<{ device_id: string; enrolled_at: string }>;
  list(): Promise<DeviceInfo[]>;
  /** Null for an unknown device. Revoking twice keeps the first record. */
  revoke(deviceId: string, coordinatorId: string): Promise<DeviceInfo | null>;
  /** The check that runs before a report is stored. */
  verifySubmission(submission: Submission): Promise<void>;
}

export interface DeviceDeps {
  pool: Pool;
  inviteTtlHours: number;
  enrolments: WindowLimiter;
  reportsPerDevice: WindowLimiter;
  now?: () => number;
}

/** A phone's clock may run this far ahead (S4.3). */
const MAX_FUTURE_MS = 5 * 60_000;

const LIST_SQL = `
  SELECT d.device_id, d.enrolled_at, d.revoked_at, c.username AS revoked_by,
         count(r.report_id)::int AS report_count, max(r.received_at) AS last_report_at
    FROM devices d
    LEFT JOIN coordinators c ON c.coordinator_id = d.revoked_by
    LEFT JOIN reports r ON r.device_id = d.device_id`;

interface DeviceRow {
  device_id: string;
  enrolled_at: Date;
  revoked_at: Date | null;
  revoked_by: string | null;
  report_count: number;
  last_report_at: Date | null;
}

const toInfo = (row: DeviceRow): DeviceInfo => ({
  device_id: row.device_id,
  enrolled_at: row.enrolled_at.toISOString(),
  revoked_at: row.revoked_at ? row.revoked_at.toISOString() : null,
  revoked_by: row.revoked_by,
  report_count: row.report_count,
  last_report_at: row.last_report_at ? row.last_report_at.toISOString() : null,
});

export function createDeviceService(deps: DeviceDeps): DeviceService {
  const { pool } = deps;
  const now = deps.now ?? Date.now;

  return {
    async createInvites(coordinatorId, count) {
      const invites: { code: string; expires_at: string }[] = [];
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        for (let i = 0; i < count; i += 1) {
          const code = encodeInviteCode(randomBytes(INVITE_CODE_BYTES));
          const inserted = await client.query<{ expires_at: Date }>(
            `INSERT INTO invites (code_sha256, created_by, expires_at)
             VALUES ($1, $2, now() + make_interval(hours => $3))
             RETURNING expires_at`,
            [sha256Hex(code), coordinatorId, deps.inviteTtlHours],
          );
          const row = inserted.rows[0];
          if (!row) throw new Error("invite insert returned no row");
          invites.push({ code, expires_at: row.expires_at.toISOString() });
        }
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
      return invites;
    },

    async enrol(inviteCode, publicKey) {
      if (!deps.enrolments.take("enrol")) {
        throw new HttpError(
          429,
          "rate_limited",
          "Too many phones are setting up at once. Try again in a minute.",
        );
      }
      const spki = fromBase64Url(publicKey);
      if (!spki || !parsePublicKey(spki)) {
        throw new HttpError(
          400,
          "invalid_request",
          "The public key must be an ECDSA P-256 key in SPKI form.",
        );
      }
      const deviceId = sha256Hex(spki);
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        // The row lock makes this single use: a second request with the same
        // code waits here, then finds used_at set (S1.2).
        const spent = await client.query(
          `UPDATE invites SET used_at = now()
            WHERE code_sha256 = $1 AND used_at IS NULL AND expires_at > now()`,
          [sha256Hex(inviteCode)],
        );
        if (spent.rowCount !== 1) throw inviteRefused();
        const inserted = await client.query<{ enrolled_at: Date }>(
          `INSERT INTO devices (device_id, public_key) VALUES ($1, $2)
           ON CONFLICT (device_id) DO NOTHING
           RETURNING enrolled_at`,
          [deviceId, Buffer.from(spki)],
        );
        const row = inserted.rows[0];
        // This key is enrolled already. The invite stays unspent (rollback).
        if (!row) throw inviteRefused();
        // The entry commits with the device row, or neither does (S4.4).
        const deviceName = await requireDeviceNamer(client);
        await appendAudit(
          client,
          auditEvents.deviceEnrolled(deviceName(deviceId), row.enrolled_at),
        );
        await client.query("COMMIT");
        return {
          device_id: deviceId,
          enrolled_at: row.enrolled_at.toISOString(),
        };
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },

    async list() {
      const rows = await pool.query<DeviceRow>(
        `${LIST_SQL} GROUP BY d.device_id, c.username ORDER BY d.enrolled_at DESC, d.device_id`,
      );
      return rows.rows.map(toInfo);
    },

    async revoke(deviceId, coordinatorId) {
      await inTransaction(pool, async (client) => {
        const revoked = await client.query<{ revoked_at: Date }>(
          `UPDATE devices SET revoked_at = now(), revoked_by = $2
            WHERE device_id = $1 AND revoked_at IS NULL
            RETURNING revoked_at`,
          [deviceId, coordinatorId],
        );
        const row = revoked.rows[0];
        // Revoking twice keeps the first record and writes no second entry.
        if (row) {
          const deviceName = await requireDeviceNamer(client);
          await appendAudit(
            client,
            auditEvents.deviceRevoked(
              deviceName(deviceId),
              row.revoked_at,
              coordinatorId,
            ),
          );
        }
      });
      const rows = await pool.query<DeviceRow>(
        `${LIST_SQL} WHERE d.device_id = $1 GROUP BY d.device_id, c.username`,
        [deviceId],
      );
      const row = rows.rows[0];
      return row ? toInfo(row) : null;
    },

    async verifySubmission({ payload, payloadCanonical, signature }) {
      const found = await pool.query<{
        public_key: Buffer;
        revoked_at: Date | null;
      }>("SELECT public_key, revoked_at FROM devices WHERE device_id = $1", [
        payload.device_id,
      ]);
      const device = found.rows[0];
      if (!device) {
        throw new HttpError(
          401,
          "unknown_device",
          "This phone is not set up with this observer group.",
        );
      }
      if (device.revoked_at) {
        throw new HttpError(
          403,
          "device_revoked",
          "This phone's access was withdrawn. Ask your coordinator.",
        );
      }
      const key = parsePublicKey(device.public_key);
      const raw = fromBase64Url(signature);
      // The signature covers the canonical bytes the server computed itself
      // from the parsed payload, never the bytes as they arrived (S4.1).
      const valid =
        key !== null &&
        raw !== null &&
        raw.length === 64 &&
        verify(
          "sha256",
          utf8Bytes(payloadCanonical),
          { key, dsaEncoding: "ieee-p1363" },
          raw,
        );
      if (!valid) {
        throw new HttpError(
          401,
          "bad_signature",
          "The report's signature does not verify.",
        );
      }
      // A late report is fine: offline reports arrive hours after capture.
      if (Date.parse(payload.captured_at) > now() + MAX_FUTURE_MS) {
        throw new HttpError(
          400,
          "captured_in_future",
          "The report's time lies in the future. Check the phone's clock.",
        );
      }
      // Counted after the signature check, so only the device itself can
      // spend its allowance (S3.5).
      if (!deps.reportsPerDevice.take(payload.device_id)) {
        throw new HttpError(
          429,
          "rate_limited",
          "Too many reports from this phone at once. Try again in a minute.",
        );
      }
    },
  };
}
