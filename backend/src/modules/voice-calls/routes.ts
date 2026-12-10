import { Router } from "express";
import { requirePermission } from "../../middleware/rbac";
import * as controller from "./controller";

/** Mounted behind authenticate + resolveTenant. */
export const voiceCallsRouter = Router();

voiceCallsRouter.get("/", requirePermission("rsvp:view"), controller.listCalls);
voiceCallsRouter.post("/queue", requirePermission("reminders:configure"), controller.queueCalls);
voiceCallsRouter.get("/tickets", requirePermission("rsvp:view"), controller.listTickets);
voiceCallsRouter.patch("/tickets/:id", requirePermission("rsvp:update"), controller.resolveTicket);
