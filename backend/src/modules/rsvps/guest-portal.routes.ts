import { Router } from "express";
import { z } from "zod";
import { sendSuccess } from "../../common/utils/response";
import { objectIdSchema } from "../../common/validators/common";
import { authenticateGuest } from "../../middleware/guest-auth";
import { recordDailyAttendanceReply } from "./daily-attendance.service";
import { guestPortalRsvpSchema } from "./schema";
import * as portalService from "./guest-portal.service";

/** Public guest self-service routes; token is verified per-request by authenticateGuest. */
export const guestPortalRouter = Router();

guestPortalRouter.get("/:token", authenticateGuest, async (req, res) => {
  const data = await portalService.getGuestPortal(req.guestAuth!);
  sendSuccess(req, res, data);
});

guestPortalRouter.post("/:token/rsvp", authenticateGuest, async (req, res) => {
  const body = guestPortalRsvpSchema.parse(req.body);
  const data = await portalService.submitGuestPortalRsvp(req.guestAuth!, body);
  sendSuccess(req, res, data, { message: "RSVP saved" });
});

guestPortalRouter.post("/:token/daily-attendance", authenticateGuest, async (req, res) => {
  const body = z
    .object({ sessionId: objectIdSchema, status: z.enum(["attending", "declined"]) })
    .parse(req.body);
  const data = await recordDailyAttendanceReply(req.guestAuth!, body.sessionId, body.status);
  sendSuccess(req, res, data, { message: "Daily attendance recorded" });
});
