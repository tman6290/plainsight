import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, RequestHandler, Response } from "express";
import type { Pool } from "pg";
import {
  CSRF_HEADER,
  type CoordinatorRole,
  type SessionInfo,
} from "@plainsight/shared";
import { HttpError } from "../http/errors.js";
import {
  createFailureTracker,
  createWindowLimiter,
  type FailureTracker,
  type WindowLimiter,
} from "./limits.js";
import { burnPasswordCheck, verifyPassword } from "./passwords.js";

// Coordinator sessions (S2.3 to S2.7). The session lives in PostgreSQL. The
// cookie holds a random id and the table holds its hash.

/** `__Host-` makes the browser insist on Secure, Path=/ and no Domain (S2.4). */
export const SESSION_COOKIE = "__Host-ps_session";
const COOKIE_FLAGS = "Path=/; HttpOnly; Secure; SameSite=Strict";
const IDLE = "30 minutes";
const ABSOLUTE = "12 hours";

export interface Session {
  coordinatorId: string;
  username: string;
  role: CoordinatorRole;
  csrfToken: string;
  /** Hash of the cookie value: the key of the session row. */
  key: string;
}

export interface SessionService {
  /** Checks the password and opens a session. Throws 401 or 429. */
  signIn(
    username: string,
    password: string,
  ): Promise<{ cookieValue: string; session: Session }>;
  find(cookieValue: string | null): Promise<Session | null>;
  signOut(cookieValue: string | null): Promise<void>;
}

const sha256 = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex");

const token = (): string => randomBytes(32).toString("base64url");

export function createSessionService(
  pool: Pool,
  signInsPerMinute: number,
  limits: { failures?: FailureTracker; all?: WindowLimiter } = {},
): SessionService {
  const failures = limits.failures ?? createFailureTracker();
  const all = limits.all ?? createWindowLimiter(signInsPerMinute);

  return {
    async signIn(rawUsername, password) {
      const username = rawUsername.trim().toLowerCase();
      // One limit for every sign-in and one per account name, whether or not
      // the account exists. Neither reads a client address (S2.3, S3.5).
      const wait = failures.lockedFor(username);
      if (wait > 0 || !all.take("sign-in")) {
        throw new HttpError(
          429,
          "too_many_attempts",
          "Too many sign-in attempts. Wait a few minutes and try again.",
        );
      }
      const found = await pool.query<{
        coordinator_id: string;
        username: string;
        password_hash: string;
        role: CoordinatorRole;
      }>(
        "SELECT coordinator_id, username, password_hash, role FROM coordinators WHERE username = $1",
        [username],
      );
      const row = found.rows[0];
      let ok = false;
      if (row) ok = await verifyPassword(password, row.password_hash);
      else await burnPasswordCheck(password);
      if (!row || !ok) {
        failures.fail(username);
        // One message for an unknown account and a wrong password (S2.3).
        throw new HttpError(
          401,
          "invalid_credentials",
          "The username or password is wrong.",
        );
      }
      failures.clear(username);

      const cookieValue = token();
      const csrfToken = token();
      await pool.query(
        `DELETE FROM sessions
          WHERE created_at < now() - interval '${ABSOLUTE}'
             OR last_seen_at < now() - interval '${IDLE}'`,
      );
      await pool.query(
        "INSERT INTO sessions (session_sha256, coordinator_id, csrf_token) VALUES ($1, $2, $3)",
        [sha256(cookieValue), row.coordinator_id, csrfToken],
      );
      return {
        cookieValue,
        session: {
          coordinatorId: row.coordinator_id,
          username: row.username,
          role: row.role,
          csrfToken,
          key: sha256(cookieValue),
        },
      };
    },

    async find(cookieValue) {
      if (!cookieValue || !/^[A-Za-z0-9_-]{43}$/.test(cookieValue)) return null;
      const key = sha256(cookieValue);
      const found = await pool.query<{
        coordinator_id: string;
        username: string;
        role: CoordinatorRole;
        csrf_token: string;
      }>(
        `SELECT c.coordinator_id, c.username, c.role, s.csrf_token
           FROM sessions s JOIN coordinators c USING (coordinator_id)
          WHERE s.session_sha256 = $1
            AND s.created_at > now() - interval '${ABSOLUTE}'
            AND s.last_seen_at > now() - interval '${IDLE}'`,
        [key],
      );
      const row = found.rows[0];
      if (!row) {
        // Expired or unknown: leave no stale row behind.
        await pool.query("DELETE FROM sessions WHERE session_sha256 = $1", [
          key,
        ]);
        return null;
      }
      await pool.query(
        `UPDATE sessions SET last_seen_at = now()
          WHERE session_sha256 = $1 AND last_seen_at < now() - interval '1 minute'`,
        [key],
      );
      return {
        coordinatorId: row.coordinator_id,
        username: row.username,
        role: row.role,
        csrfToken: row.csrf_token,
        key,
      };
    },

    async signOut(cookieValue) {
      if (!cookieValue) return;
      await pool.query("DELETE FROM sessions WHERE session_sha256 = $1", [
        sha256(cookieValue),
      ]);
    },
  };
}

export function readSessionCookie(req: Request): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === SESSION_COOKIE)
      return part.slice(at + 1).trim();
  }
  return null;
}

export function setSessionCookie(res: Response, value: string): void {
  res.append("Set-Cookie", `${SESSION_COOKIE}=${value}; ${COOKIE_FLAGS}`);
}

export function clearSessionCookie(res: Response): void {
  res.append("Set-Cookie", `${SESSION_COOKIE}=; ${COOKIE_FLAGS}; Max-Age=0`);
}

export function sessionInfo(session: Session): SessionInfo {
  return {
    coordinator: { username: session.username, role: session.role },
    csrf_token: session.csrfToken,
  };
}

export function sessionOf(res: Response): Session {
  const session = (res.locals as { session?: Session }).session;
  if (!session) throw new Error("route reached without a session");
  return session;
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

export interface SessionGuards {
  /** A state-changing request must come from one of our own front ends (S2.6). */
  ownOrigin: RequestHandler;
  /** 401 without a live session. Dashboard answers are never cached (S5.7). */
  session: RequestHandler;
  /** Session, then the admin role (S2.7). */
  admin: RequestHandler[];
  /** For POST and DELETE on dashboard routes: own origin and the CSRF token (S2.6). */
  csrf: RequestHandler[];
}

export function createSessionGuards(
  sessions: SessionService,
  allowedOrigins: readonly string[],
): SessionGuards {
  const ownOrigin: RequestHandler = (req, _res, next) => {
    const origin = req.headers.origin;
    if (typeof origin !== "string" || !allowedOrigins.includes(origin)) {
      next(
        new HttpError(
          403,
          "bad_origin",
          "This request did not come from the dashboard.",
        ),
      );
      return;
    }
    next();
  };

  const session: RequestHandler = (req, res, next) => {
    res.set("Cache-Control", "no-store");
    sessions
      .find(readSessionCookie(req))
      .then((found) => {
        if (!found) {
          next(new HttpError(401, "not_signed_in", "Sign in to continue."));
          return;
        }
        (res.locals as { session?: Session }).session = found;
        next();
      })
      .catch(next);
  };

  const adminRole: RequestHandler = (_req, res, next) => {
    if (sessionOf(res).role !== "admin") {
      next(new HttpError(403, "admin_only", "This action needs an admin."));
      return;
    }
    next();
  };

  const csrfToken: RequestHandler = (req, res, next) => {
    const sent = req.get(CSRF_HEADER);
    if (!sent || !sameText(sent, sessionOf(res).csrfToken)) {
      next(
        new HttpError(
          403,
          "bad_csrf_token",
          "This request did not come from the dashboard.",
        ),
      );
      return;
    }
    next();
  };

  return {
    ownOrigin,
    session,
    admin: [session, adminRole],
    csrf: [ownOrigin, csrfToken],
  };
}
