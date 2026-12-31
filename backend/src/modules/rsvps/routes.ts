import { Router } from "express";
import { requirePermission } from "../../middleware/rbac";
import * as controller from "./controller";

/** Mounted behind authenticate + resolveTenant. */
export const rsvpsRouter = Router();

rsvpsRouter.get("/", requirePermission("rsvp:view"), controller.list);
rsvpsRouter.get("/summary", requirePermission("rsvp:view"), controller.summary);
rsvpsRouter.get("/functions", requirePermission("rsvp:view"), controller.functionSummary);
rsvpsRouter.get("/logistics", requirePermission("rsvp:view"), controller.logistics);
rsvpsRouter.get("/follow-up", requirePermission("rsvp:view"), controller.followUp);
rsvpsRouter.patch("/follow-up/:eventId", requirePermission("reminders:configure"), controller.updateFollowUp);
rsvpsRouter.get("/calls", requirePermission("rsvp:view"), controller.calls);
rsvpsRouter.post("/calls/:id/outcome", requirePermission("rsvp:update"), controller.callOutcome);
rsvpsRouter.patch("/:guestId", requirePermission("rsvp:update"), controller.update);
rsvpsRouter.patch("/:guestId/logistics", requirePermission("rsvp:update"), controller.updateLogistics);
