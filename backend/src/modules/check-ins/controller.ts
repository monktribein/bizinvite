import type { Request, Response } from "express";
import { z } from "zod";
import { actorFromRequest } from "../../common/utils/context";
import { sendSuccess } from "../../common/utils/response";
import { objectIdSchema } from "../../common/validators/common";
import * as checkInService from "./service";

const gateIdSchema = z.string().trim().min(1).max(100);
const deviceLabelSchema = z.string().trim().max(120).optional();

const scanSchema = z.object({
  qrData: z.string().trim().min(1).max(1024),
  gateId: gateIdSchema,
  paxCount: z.number().int().min(1).max(51).default(1),
  eventId: objectIdSchema.optional(),
  functionId: objectIdSchema.optional(),
  deviceLabel: deviceLabelSchema,
});

const sendOtpSchema = z.object({
  eventId: objectIdSchema,
  guestId: objectIdSchema,
  functionId: objectIdSchema.optional(),
  deviceLabel: deviceLabelSchema,
});

const verifyOtpSchema = z.object({
  eventId: objectIdSchema,
  guestId: objectIdSchema,
  code: z.string().trim().regex(/^\d{6}$/, "OTP must be 6 digits"),
  gateId: gateIdSchema,
  paxCount: z.number().int().min(1).max(51).default(1),
  functionId: objectIdSchema.optional(),
  deviceLabel: deviceLabelSchema,
});

const manualSchema = z.object({
  guestId: objectIdSchema,
  gateId: gateIdSchema,
  paxCount: z.number().int().min(1).max(51).default(1),
  reason: z.enum(["qr_missing", "no_phone_access", "wrong_number", "other"]).default("qr_missing"),
  reasonDetails: z.string().trim().max(500).optional(),
  functionId: objectIdSchema.optional(),
  deviceLabel: deviceLabelSchema,
  allowDuplicateOverride: z.boolean().optional(),
  approverEmail: z.string().trim().email().optional(),
  approverPassword: z.string().min(1).max(200).optional(),
});

const groupSchema = z.object({
  groupId: objectIdSchema,
  gateId: gateIdSchema,
  functionId: objectIdSchema.optional(),
  deviceLabel: deviceLabelSchema,
});
const lookupSchema = z.object({ eventId: objectIdSchema, q: z.string().trim().min(2).max(100) });
const summarySchema = z.object({ eventId: objectIdSchema.optional() });

/**
 * Gate outcomes (admitted, duplicate, invalid pass, invalid OTP) are returned as HTTP 200 with
 * `data.success` / `data.isDuplicate`, so scanners always receive guest details.
 */
export async function scan(req: Request, res: Response) {
  const body = scanSchema.parse(req.body);
  sendSuccess(req, res, await checkInService.scan(actorFromRequest(req), body));
}

export async function sendOtp(req: Request, res: Response) {
  const body = sendOtpSchema.parse(req.body);
  sendSuccess(req, res, await checkInService.sendOtp(actorFromRequest(req), body));
}

export async function verifyOtp(req: Request, res: Response) {
  const body = verifyOtpSchema.parse(req.body);
  sendSuccess(req, res, await checkInService.verifyOtp(actorFromRequest(req), body));
}

export async function manual(req: Request, res: Response) {
  const body = manualSchema.parse(req.body);
  sendSuccess(req, res, await checkInService.manualCheckIn(actorFromRequest(req), body));
}

export async function group(req: Request, res: Response) {
  const body = groupSchema.parse(req.body);
  sendSuccess(req, res, await checkInService.groupCheckIn(actorFromRequest(req), body));
}

export async function lookup(req: Request, res: Response) {
  const query = lookupSchema.parse(req.query);
  sendSuccess(req, res, await checkInService.lookup(req.tenant!.organizationId, query));
}

export async function summary(req: Request, res: Response) {
  const { eventId } = summarySchema.parse(req.query);
  sendSuccess(req, res, await checkInService.liveSummary(req.tenant!.organizationId, eventId));
}
