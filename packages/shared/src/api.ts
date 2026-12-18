import { z } from "zod";
import { signatureSchema } from "./device.js";
import { receiptV1Schema } from "./trust.js";
import { reportStatusSchema } from "./review.js";

// Request and response shapes for the /v1 API. Both front ends parse responses
// with these schemas, so a drift between client and server fails loudly.

export const apiErrorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

export const healthSchema = z.object({
  status: z.literal("ok"),
  version: z.string(),
});

/**
 * What the phone gets back after an upload: the report's status, and receipt
 * v1 with the server's signature over its canonical form. A repeated upload
 * gets the same receipt.
 */
export const reportAckSchema = z.object({
  report: z.object({
    report_id: z.string(),
    payload_sha256: z.string(),
    received_at: z.string(),
    status: reportStatusSchema,
  }),
  receipt: receiptV1Schema,
  signature: signatureSchema,
});
export type ReportAck = z.infer<typeof reportAckSchema>;

export const reportIdParamSchema = z.strictObject({ id: z.uuid() });

// Coordinator sign-in, invites and devices (prompt 04).

export const coordinatorRoleSchema = z.enum(["coordinator", "admin"]);
export type CoordinatorRole = z.infer<typeof coordinatorRoleSchema>;

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const MIN_PASSWORD_CHARS = 12;
export const MAX_PASSWORD_CHARS = 200;

export const signInRequestSchema = z.strictObject({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(MAX_PASSWORD_CHARS),
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

/** The signed-in coordinator, with the CSRF token each state-changing request must carry. */
export const sessionSchema = z.object({
  coordinator: z.object({ username: z.string(), role: coordinatorRoleSchema }),
  csrf_token: z.string(),
});
export type SessionInfo = z.infer<typeof sessionSchema>;

export const CSRF_HEADER = "X-CSRF-Token";

export const MAX_INVITES_PER_REQUEST = 50;
export const createInvitesRequestSchema = z.strictObject({
  count: z.number().int().min(1).max(MAX_INVITES_PER_REQUEST),
});

/** New invites. The code appears in this response once and nowhere else. */
export const newInvitesSchema = z.object({
  invites: z.array(z.object({ code: z.string(), expires_at: z.string() })),
});
export type NewInvites = z.infer<typeof newInvitesSchema>;

export const deviceSchema = z.object({
  device_id: z.string(),
  enrolled_at: z.string(),
  revoked_at: z.string().nullable(),
  /** The admin's username. */
  revoked_by: z.string().nullable(),
  report_count: z.number().int(),
  last_report_at: z.string().nullable(),
});
export type DeviceInfo = z.infer<typeof deviceSchema>;

export const deviceListSchema = z.object({
  devices: z.array(deviceSchema),
  /** How long a new invite lasts, from the server's INVITE_TTL_HOURS. */
  invite_ttl_hours: z.number().int().min(1).max(168),
});
export type DeviceList = z.infer<typeof deviceListSchema>;

export const deviceIdParamSchema = z.strictObject({
  id: z.string().regex(/^[0-9a-f]{64}$/),
});
