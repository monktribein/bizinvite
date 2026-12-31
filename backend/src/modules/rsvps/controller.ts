import type { Request, Response } from "express";
import { z } from "zod";
import { actorFromRequest } from "../../common/utils/context";
import { sendPaginated, sendSuccess } from "../../common/utils/response";
import { objectIdSchema, paginationSchema, parseId } from "../../common/validators/common";
import * as followUpService from "./follow-up.service";
import { callOutcomeSchema, followUpSettingsSchema, listRsvpsQuerySchema, updateLogisticsSchema, updateRsvpSchema } from "./schema";
import * as rsvpService from "./service";

export async function list(req: Request, res: Response) {
  const page = paginationSchema.parse(req.query);
  const filters = listRsvpsQuerySchema.parse(req.query);
  const { items, total } = await rsvpService.listRsvps(req.tenant!.organizationId, filters, page);
  sendPaginated(req, res, items, { ...page, total });
}

export async function summary(req: Request, res: Response) {
  const { eventId } = z.object({ eventId: objectIdSchema.optional() }).parse(req.query);
  sendSuccess(req, res, await rsvpService.getRsvpSummary(req.tenant!.organizationId, eventId));
}

/** PATCH /rsvps/:guestId — staff/manual correction. :guestId is the invitation id. */
export async function update(req: Request, res: Response) {
  const guestId = parseId(req.params.guestId, "Guest");
  const body = updateRsvpSchema.parse(req.body);
  const { record, ignoredRequirements } = await rsvpService.setRsvp(actorFromRequest(req), guestId, body);
  sendSuccess(req, res, record, {
    message: ignoredRequirements.length
      ? `RSVP updated. Not collected for this event and ignored: ${ignoredRequirements.join(", ")}`
      : "RSVP updated",
  });
}

export async function functionSummary(req: Request, res: Response) {
  const { eventId } = z.object({ eventId: objectIdSchema }).parse(req.query);
  sendSuccess(req, res, await rsvpService.getFunctionRsvpSummary(req.tenant!.organizationId, eventId));
}

export async function logistics(req: Request, res: Response) {
  const { eventId } = z.object({ eventId: objectIdSchema }).parse(req.query);
  sendSuccess(req, res, await rsvpService.listLogistics(req.tenant!.organizationId, eventId));
}

export async function updateLogistics(req: Request, res: Response) {
  const guestId = parseId(req.params.guestId, "Guest");
  const body = updateLogisticsSchema.parse(req.body);
  sendSuccess(req, res, await rsvpService.updateGuestLogistics(actorFromRequest(req), guestId, body), {
    message: "Logistics updated",
  });
}

export async function followUp(req: Request, res: Response) {
  const { eventId } = z.object({ eventId: objectIdSchema }).parse(req.query);
  sendSuccess(req, res, await followUpService.getFollowUpSettings(req.tenant!.organizationId, eventId));
}

export async function updateFollowUp(req: Request, res: Response) {
  const eventId = parseId(req.params.eventId, "Event");
  const body = followUpSettingsSchema.parse(req.body);
  sendSuccess(req, res, await followUpService.updateFollowUpSettings(actorFromRequest(req), eventId, body), { message: "RSVP reminders updated" });
}

export async function calls(req: Request, res: Response) {
  const { eventId } = z.object({ eventId: objectIdSchema }).parse(req.query);
  sendSuccess(req, res, await followUpService.listCallTasks(req.tenant!.organizationId, eventId));
}

export async function callOutcome(req: Request, res: Response) {
  const taskId = parseId(req.params.id, "Call");
  const body = callOutcomeSchema.parse(req.body);
  sendSuccess(req, res, await followUpService.recordCallOutcome(actorFromRequest(req), taskId, body), { message: "Call saved" });
}
