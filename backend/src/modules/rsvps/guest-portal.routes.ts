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

// The frontend is served from another origin, so its <img> tags need these to be cross-origin readable.
guestPortalRouter.get("/:token/functions/:sessionId/card", authenticateGuest, async (req, res) => {
  const card = await portalService.getGuestFunctionCard(req.guestAuth!, objectIdSchema.parse(req.params.sessionId));
  res.setHeader("Content-Type", card.mimeType);
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  res.setHeader("Cache-Control", "private, max-age=300");
  res.end(card.buffer);
});

guestPortalRouter.get("/:token/trips/:tripId/vehicle-photo", authenticateGuest, async (req, res) => {
  const { media, stream } = await portalService.getGuestVehiclePhoto(req.guestAuth!, objectIdSchema.parse(req.params.tripId));
  res.setHeader("Content-Type", media.mimeType);
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  res.setHeader("Cache-Control", "private, max-age=300");
  stream.on("error", () => res.destroy());
  stream.pipe(res);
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

guestPortalRouter.post("/:token/logistics/confirm-accommodation", authenticateGuest, async (req, res) => {
  const data = await portalService.confirmGuestAccommodation(req.guestAuth!);
  sendSuccess(req, res, data, { message: "Accommodation confirmed" });
});

guestPortalRouter.post("/:token/logistics/confirm-trip", authenticateGuest, async (req, res) => {
  const body = z.object({ tripId: objectIdSchema, stage: z.enum(["picked_up", "dropped"]) }).parse(req.body);
  const data = await portalService.confirmGuestTripStage(req.guestAuth!, body.tripId, body.stage);
  sendSuccess(req, res, data, { message: "Trip confirmation saved" });
});

guestPortalRouter.post("/:token/logistics/return-choice", authenticateGuest, async (req, res) => {
  const body = z
    .object({
      choice: z.enum(["personal_or_friend", "reached_home", "requested_organizer_drop"]),
      departureDropTime: z.string().datetime().optional(),
      departureDropLocation: z.string().trim().max(300).optional(),
    })
    .parse(req.body);
  const data = await portalService.submitGuestReturnChoice(req.guestAuth!, body);
  sendSuccess(req, res, data, { message: "Return transport preference saved" });
});
