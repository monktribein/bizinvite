import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../common/utils/response";
import { objectIdSchema, parseId } from "../../common/validators/common";
import * as billingService from "./service";

const planSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: z.string().trim().max(120).optional(),
  price: z.number().min(0),
  currency: z.string().trim().max(10).default("INR"),
  maxGuests: z.number().int().min(1),
  maxEventDays: z.number().int().min(1),
  maxEvents: z.number().int().min(1),
  features: z
    .object({
      video: z.boolean().optional(),
      voiceCalls: z.boolean().optional(),
      qrPasses: z.boolean().optional(),
    })
    .optional(),
  isActive: z.boolean().optional(),
});

export async function usage(req: Request, res: Response) {
  sendSuccess(req, res, await billingService.getUsage(req.tenant!.organizationId));
}

export async function subscription(req: Request, res: Response) {
  sendSuccess(req, res, await billingService.getSubscription(req.tenant!.organizationId));
}

export async function invoices(req: Request, res: Response) {
  sendSuccess(req, res, await billingService.listInvoices(req.tenant!.organizationId));
}

export async function listPlans(req: Request, res: Response) {
  sendSuccess(req, res, await billingService.listPlans(Boolean(req.auth?.isPlatformAdmin)));
}

export async function createPlan(req: Request, res: Response) {
  const body = planSchema.parse(req.body);
  sendSuccess(req, res, await billingService.createPlan(body), { status: 201, message: "Plan created" });
}

export async function updatePlan(req: Request, res: Response) {
  const id = parseId(req.params.id, "Plan");
  const body = planSchema.partial().parse(req.body);
  sendSuccess(req, res, await billingService.updatePlan(id, body), { message: "Plan updated" });
}

export async function setOrgSubscription(req: Request, res: Response) {
  const orgId = parseId(req.params.orgId, "Organization");
  const body = z
    .object({
      status: z.enum(["pending_payment", "active", "expired"]),
      planId: objectIdSchema.optional(),
    })
    .parse(req.body);
  sendSuccess(
    req,
    res,
    await billingService.setOrganizationSubscriptionStatus(orgId, body.status, body.planId),
    { message: `Subscription updated to ${body.status}` }
  );
}
