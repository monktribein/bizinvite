import type { Request, Response } from "express";
import { z } from "zod";
import { sendSuccess } from "../../common/utils/response";
import { objectIdSchema, parseId } from "../../common/validators/common";
import * as billingService from "./service";
import * as creditService from "./credit.service";
import * as entitlementsService from "./entitlements.service";
import * as lifecycleService from "./lifecycle.service";
import * as orderService from "./order.service";
import * as razorpayService from "./razorpay.service";
import * as reportsService from "./reports.service";
import { MESSAGE_CATEGORIES } from "./credit.model";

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

export async function entitlements(req: Request, res: Response) {
  const eventId = typeof req.query.eventId === "string" ? req.query.eventId : undefined;
  const [ent, metrics] = await Promise.all([
    entitlementsService.getEntitlements(req.tenant!.organizationId),
    entitlementsService.getGuestContactMetrics(req.tenant!.organizationId, eventId),
  ]);
  sendSuccess(req, res, { ...ent, metrics });
}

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

export async function createRazorpayOrder(req: Request, res: Response) {
  const body = z
    .object({
      planId: objectIdSchema.optional(),
      orderId: objectIdSchema.optional(),
    })
    .refine((v) => Boolean(v.planId || v.orderId), { message: "planId or orderId is required" })
    .parse(req.body);

  const result = body.orderId
    ? await razorpayService.createRazorpayOrderForCommercialOrder(req.tenant!.organizationId, body.orderId)
    : await razorpayService.createRazorpayOrder(req.tenant!.organizationId, body.planId!);
  sendSuccess(req, res, result, { status: 201 });
}

export async function verifyRazorpayPayment(req: Request, res: Response) {
  const body = z
    .object({
      razorpay_order_id: z.string().trim().min(1),
      razorpay_payment_id: z.string().trim().min(1),
      razorpay_signature: z.string().trim().min(1),
      planId: objectIdSchema.optional(),
      localOrderId: objectIdSchema.optional(),
    })
    .refine((v) => Boolean(v.planId || v.localOrderId), { message: "planId or localOrderId is required" })
    .parse(req.body);

  const result = body.localOrderId
    ? await razorpayService.verifyRazorpayCommercialOrder(req.tenant!.organizationId, {
        razorpay_order_id: body.razorpay_order_id,
        razorpay_payment_id: body.razorpay_payment_id,
        razorpay_signature: body.razorpay_signature,
        localOrderId: body.localOrderId,
      })
    : await razorpayService.verifyRazorpayPayment(req.tenant!.organizationId, {
        razorpay_order_id: body.razorpay_order_id,
        razorpay_payment_id: body.razorpay_payment_id,
        razorpay_signature: body.razorpay_signature,
        planId: body.planId!,
      });

  sendSuccess(req, res, result, {
    message: "Payment verified and activated",
  });
}

export async function completeTestOrderPayment(req: Request, res: Response) {
  const orderId = parseId(req.params.id, "Order");
  sendSuccess(req, res, await razorpayService.completeTestOrderPayment(req.tenant!.organizationId, orderId), {
    message: "Test payment completed and order fulfilled",
  });
}

export async function completeTestPlanActivation(req: Request, res: Response) {
  sendSuccess(
    req,
    res,
    await razorpayService.completeTestPlanActivation(req.tenant!.organizationId, req.auth!.userId),
    { message: "Test plan activated with features and credits" }
  );
}

export async function getWallet(req: Request, res: Response) {
  const wallet = await creditService.ensureCreditWallet(req.tenant!.organizationId);
  sendSuccess(req, res, wallet.toJSON());
}

export async function getWalletTransactions(req: Request, res: Response) {
  sendSuccess(req, res, await creditService.listWalletTransactions(req.tenant!.organizationId));
}

export async function estimateCampaign(req: Request, res: Response) {
  const body = z
    .object({
      recipientCount: z.number().int().min(0),
      messageCategory: z.enum(MESSAGE_CATEGORIES).default("marketing"),
      recipientCountry: z.string().trim().max(8).default("IN"),
    })
    .parse(req.body);
  sendSuccess(
    req,
    res,
    await creditService.estimateCampaignCredits(
      req.tenant!.organizationId,
      body.recipientCount,
      body.messageCategory,
      body.recipientCountry
    )
  );
}

export async function listCreditRates(req: Request, res: Response) {
  sendSuccess(req, res, await creditService.listCreditRates());
}

export async function createCreditRate(req: Request, res: Response) {
  const body = z
    .object({
      messageCategory: z.enum(MESSAGE_CATEGORIES),
      recipientCountry: z.string().trim().max(8).optional(),
      providerCostPaise: z.number().int().min(0),
      creditsRequired: z.number().int().min(0),
      effectiveDate: z.coerce.date(),
      rateVersion: z.string().trim().min(1).max(32),
      provider: z.string().trim().max(40).optional(),
      isActive: z.boolean().optional(),
    })
    .parse(req.body);
  sendSuccess(req, res, await creditService.upsertCreditRate(body), { status: 201, message: "Credit rate saved" });
}

export async function adjustWallet(req: Request, res: Response) {
  const walletId = parseId(req.params.id, "CreditWallet");
  const body = z
    .object({
      delta: z.number().int().refine((n) => n !== 0, "Delta cannot be zero"),
      reason: z.string().trim().min(3).max(500),
      idempotencyKey: z.string().trim().min(1).max(128).optional(),
    })
    .parse(req.body);
  const key = body.idempotencyKey ?? `adj_${walletId}_${Date.now()}`;
  const updated = await creditService.adjustWalletCredits(walletId, body.delta, body.reason, req.auth!.userId, key);
  sendSuccess(req, res, updated?.toJSON(), { message: "Wallet adjusted" });
}

export async function listAddOns(req: Request, res: Response) {
  sendSuccess(req, res, await orderService.listAddOns());
}

export async function listOrders(req: Request, res: Response) {
  sendSuccess(req, res, await orderService.listOrders(req.tenant!.organizationId));
}

export async function createOrder(req: Request, res: Response) {
  const body = z
    .object({
      packageId: objectIdSchema.optional(),
      addOnId: objectIdSchema.optional(),
      quantity: z.number().int().min(1).optional(),
      termsAccepted: z.boolean(),
      couponCode: z.string().trim().max(32).optional(),
      idempotencyKey: z.string().trim().max(128).optional(),
    })
    .parse(req.body);

  if (body.packageId) {
    const order = await orderService.createPackageOrder(req.tenant!.organizationId, req.auth!.userId, {
      packageId: body.packageId,
      termsAccepted: body.termsAccepted,
      couponCode: body.couponCode,
      idempotencyKey: body.idempotencyKey,
    });
    return sendSuccess(req, res, order, { status: 201, message: "Order created" });
  }
  if (body.addOnId) {
    const order = await orderService.createAddOnOrder(req.tenant!.organizationId, req.auth!.userId, {
      addOnId: body.addOnId,
      quantity: body.quantity,
      termsAccepted: body.termsAccepted,
      idempotencyKey: body.idempotencyKey,
    });
    return sendSuccess(req, res, order, { status: 201, message: "Add-on order created" });
  }
  return sendSuccess(req, res, null, { status: 400, message: "packageId or addOnId is required" });
}

export async function listAdminOrders(req: Request, res: Response) {
  sendSuccess(req, res, await orderService.listAdminOrders());
}

export async function verifyOfflineOrder(req: Request, res: Response) {
  const orderId = parseId(req.params.id, "Order");
  const { notes } = z.object({ notes: z.string().max(500).optional() }).parse(req.body ?? {});
  sendSuccess(req, res, await orderService.verifyOfflineOrder(orderId, req.auth!.userId, notes), {
    message: "Offline payment verified and fulfilled",
  });
}

export async function refundOrder(req: Request, res: Response) {
  const orderId = parseId(req.params.id, "Order");
  const { reason } = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);
  sendSuccess(req, res, await orderService.refundOrder(orderId, req.auth!.userId, reason), {
    message: "Order refunded",
  });
}

export async function upgradePreview(req: Request, res: Response) {
  const { toPackageId } = z.object({ toPackageId: objectIdSchema }).parse(req.body);
  sendSuccess(req, res, await lifecycleService.previewUpgrade(req.tenant!.organizationId, toPackageId));
}

export async function upgradeSubscription(req: Request, res: Response) {
  const { toPackageId } = z.object({ toPackageId: objectIdSchema }).parse(req.body);
  sendSuccess(
    req,
    res,
    await lifecycleService.executeUpgrade(req.tenant!.organizationId, toPackageId, req.auth!.userId),
    { message: "Package upgraded" }
  );
}

export async function renewSubscription(req: Request, res: Response) {
  const { extendDays } = z.object({ extendDays: z.number().int().min(1).default(30) }).parse(req.body ?? {});
  sendSuccess(req, res, await lifecycleService.renewSubscription(req.tenant!.organizationId, extendDays), {
    message: "Subscription renewed",
  });
}

export async function validateCoupon(req: Request, res: Response) {
  const body = z
    .object({
      code: z.string().trim().min(1),
      subtotalPaise: z.number().int().min(0),
      categoryCode: z.string().trim().optional(),
    })
    .parse(req.body);
  sendSuccess(req, res, await lifecycleService.validateCoupon(body.code, body.subtotalPaise, body.categoryCode));
}

export async function createCoupon(req: Request, res: Response) {
  const body = z
    .object({
      code: z.string().trim().min(2).max(32),
      discountType: z.enum(["fixed_paise", "percentage"]),
      discountValue: z.number().int().min(1),
      maxDiscountPaise: z.number().int().min(0).optional(),
      minOrderPaise: z.number().int().min(0).optional(),
      eligibleCategoryCodes: z.array(z.string()).optional(),
      maxTotalRedemptions: z.number().int().min(1).optional(),
      startsAt: z.coerce.date(),
      expiresAt: z.coerce.date(),
    })
    .parse(req.body);
  sendSuccess(req, res, await lifecycleService.createCoupon(body), { status: 201, message: "Coupon created" });
}

export async function createServiceRequest(req: Request, res: Response) {
  const body = z
    .object({
      serviceCode: z.string().trim().min(2).max(32),
      serviceName: z.string().trim().min(2).max(120),
      notes: z.string().max(1000).optional(),
    })
    .parse(req.body);
  sendSuccess(
    req,
    res,
    await lifecycleService.createServiceRequest(req.tenant!.organizationId, body.serviceCode, body.serviceName, body.notes),
    { status: 201, message: "Service request submitted" }
  );
}

export async function commercialReports(req: Request, res: Response) {
  sendSuccess(req, res, await reportsService.getCommercialReport());
}

export async function exportCommercialReports(req: Request, res: Response) {
  const csv = await reportsService.exportCommercialReportCsv();
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="aamantra-commercial-report.csv"');
  res.status(200).send(csv);
}

export async function listAdminOrganizations(req: Request, res: Response) {
  sendSuccess(req, res, await reportsService.listAdminOrganizations());
}

export async function grantTestPlan(req: Request, res: Response) {
  const orgId = parseId(req.params.orgId, "Organization");
  const body = z
    .object({
      packageCode: z.string().trim().max(32).optional(),
      testCredits: z.number().int().min(0).max(10000).optional(),
      validityDays: z.number().int().min(1).max(365).optional(),
    })
    .parse(req.body ?? {});
  sendSuccess(req, res, await reportsService.grantTestPlanToOrg(orgId, req.auth!.userId, body), {
    message: "Test plan activated and credits granted",
  });
}

export async function updateOrgFeatureOverrides(req: Request, res: Response) {
  const orgId = parseId(req.params.orgId, "Organization");
  const body = z
    .object({
      grantedFeatures: z.array(z.string()).optional(),
      revokedFeatures: z.array(z.string()).optional(),
    })
    .parse(req.body);
  sendSuccess(req, res, await reportsService.updateOrgFeatureOverrides(orgId, body), {
    message: "Feature overrides updated",
  });
}
