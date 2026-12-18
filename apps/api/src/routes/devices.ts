import { Router } from "express";
import {
  createInvitesRequestSchema,
  deviceIdParamSchema,
  enrolRequestSchema,
  type DeviceList,
  type EnrolResponse,
  type NewInvites,
} from "@plainsight/shared";
import { HttpError } from "../http/errors.js";
import type { DeviceService } from "../services/devices.js";
import { sessionOf, type SessionGuards } from "../services/sessions.js";

export function deviceRoutes(
  devices: DeviceService,
  guards: SessionGuards,
  inviteTtlHours: number,
): Router {
  const router = Router();

  // Observer route: no session. The invite code is the credential.
  router.post("/devices", (req, res, next) => {
    void (async () => {
      const body = enrolRequestSchema.safeParse(req.body);
      if (!body.success) {
        throw new HttpError(
          400,
          "invalid_request",
          "Send an invite code and a public key.",
        );
      }
      const device = await devices.enrol(
        body.data.invite_code,
        body.data.public_key,
      );
      const answer: EnrolResponse = { device };
      res.status(201).set("Cache-Control", "no-store").json(answer);
    })().catch(next);
  });

  // Dashboard routes: admin only (S2.7).
  router.post("/invites", ...guards.admin, ...guards.csrf, (req, res, next) => {
    void (async () => {
      const body = createInvitesRequestSchema.safeParse(req.body);
      if (!body.success) {
        throw new HttpError(
          400,
          "invalid_request",
          "count must be a whole number from 1 to 50.",
        );
      }
      const answer: NewInvites = {
        invites: await devices.createInvites(
          sessionOf(res).coordinatorId,
          body.data.count,
        ),
      };
      res.status(201).json(answer);
    })().catch(next);
  });

  router.get("/devices", ...guards.admin, (_req, res, next) => {
    void (async () => {
      const answer: DeviceList = {
        devices: await devices.list(),
        invite_ttl_hours: inviteTtlHours,
      };
      res.json(answer);
    })().catch(next);
  });

  router.post(
    "/devices/:id/revoke",
    ...guards.admin,
    ...guards.csrf,
    (req, res, next) => {
      void (async () => {
        const params = deviceIdParamSchema.safeParse(req.params);
        const device = params.success
          ? await devices.revoke(params.data.id, sessionOf(res).coordinatorId)
          : null;
        if (!device) throw new HttpError(404, "not_found", "No such device.");
        res.json({ device });
      })().catch(next);
    },
  );

  return router;
}
