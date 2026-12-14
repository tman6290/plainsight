import { Router } from "express";
import { signInRequestSchema } from "@plainsight/shared";
import { HttpError } from "../http/errors.js";
import {
  clearSessionCookie,
  readSessionCookie,
  sessionInfo,
  sessionOf,
  setSessionCookie,
  type SessionGuards,
  type SessionService,
} from "../services/sessions.js";

/** Coordinator sign-in, the current session, and sign-out. */
export function sessionRoutes(
  sessions: SessionService,
  guards: SessionGuards,
): Router {
  const router = Router();

  router.post("/session", guards.ownOrigin, (req, res, next) => {
    void (async () => {
      res.set("Cache-Control", "no-store");
      const body = signInRequestSchema.safeParse(req.body);
      if (!body.success) {
        throw new HttpError(
          400,
          "invalid_request",
          "Send a username and a password.",
        );
      }
      const { cookieValue, session } = await sessions.signIn(
        body.data.username,
        body.data.password,
      );
      // A new session id follows each sign-in (S2.5): end the one this
      // browser held before.
      await sessions.signOut(readSessionCookie(req));
      setSessionCookie(res, cookieValue);
      res.json(sessionInfo(session));
    })().catch(next);
  });

  router.get("/session", guards.session, (_req, res) => {
    res.json(sessionInfo(sessionOf(res)));
  });

  router.delete(
    "/session",
    guards.session,
    ...guards.csrf,
    (req, res, next) => {
      void (async () => {
        await sessions.signOut(readSessionCookie(req));
        clearSessionCookie(res);
        res.status(204).end();
      })().catch(next);
    },
  );

  return router;
}
