import type { Request, Response } from "express";
import { z } from "zod";
import { actorFromRequest } from "../../common/utils/context";
import { sendSuccess } from "../../common/utils/response";
import { objectIdSchema, parseId } from "../../common/validators/common";
import * as voiceService from "./service";

const queueSchema = z.object({
  eventId: objectIdSchema,
  language: z.enum(["hi", "en"]).default("hi"),
  eventGuestIds: z.array(objectIdSchema).max(500).optional(),
  mockOutcome: z.enum(["attending", "declined", "unclear", "no_answer"]).optional(),
  mockHeadcount: z.number().int().min(1).max(50).optional(),
});

export async function listCalls(req: Request, res: Response) {
  const { eventId } = z.object({ eventId: objectIdSchema }).parse(req.query);
  sendSuccess(req, res, await voiceService.listVoiceCalls(req.tenant!.organizationId, eventId));
}

export async function queueCalls(req: Request, res: Response) {
  const body = queueSchema.parse(req.body);
  const data = await voiceService.queuePendingVoiceCalls(actorFromRequest(req), body);
  sendSuccess(req, res, data, { status: 202, message: "Voice confirmation calls queued" });
}

export async function listTickets(req: Request, res: Response) {
  const { eventId } = z.object({ eventId: objectIdSchema.optional() }).parse(req.query);
  sendSuccess(req, res, await voiceService.listSupportTickets(req.tenant!.organizationId, eventId));
}

export async function resolveTicket(req: Request, res: Response) {
  const id = parseId(req.params.id, "Support ticket");
  const { resolutionNotes } = z.object({ resolutionNotes: z.string().max(2000).optional() }).parse(req.body ?? {});
  sendSuccess(req, res, await voiceService.resolveSupportTicket(req.tenant!.organizationId, id, resolutionNotes));
}
