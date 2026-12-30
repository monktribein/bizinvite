import type { Request, Response } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Errors } from "../../common/errors/app-error";
import { logger } from "../../common/utils/logger";
import { normalizeMobile } from "../../common/utils/mobile";
import { CROSS_TENANT } from "../../common/utils/model";
import { sendSuccess } from "../../common/utils/response";
import { objectIdSchema, parseId } from "../../common/validators/common";
import { recordAudit } from "../audit";
import { RefreshToken } from "../auth/model";
import { Organization } from "../organizations/model";
import { Membership, User } from "../users/model";
import { allocateCredits } from "./credit.service";
import { createEntitlementSnapshot } from "./entitlements.service";
import { Subscription } from "./model";
import { Package, SubscriptionEntitlementSnapshot } from "./package.model";

/** Platform-owner actions on a customer organization. Every route is behind requirePlatformAdmin. */

/** Financial and audit records are kept when a customer is deleted. */
const KEPT_ON_DELETE = new Set(["Order", "Payment", "Refund", "Invoice", "CreditTransaction", "CommissionRecord", "AuditLog"]);

async function loadCustomer(req: Request) {
  const id = parseId(req.params.orgId, "Organization");
  const org = await Organization.findById(id);
  if (!org) throw Errors.notFound("Organization");
  const members = await Membership.find({ organizationId: id }).setOptions(CROSS_TENANT);
  const users = await User.find({ _id: { $in: members.map((m) => m.userId) } });
  const ownerId = members.find((m) => m.role === "ORGANIZATION_OWNER")?.userId;
  return { id, org, users, owner: users.find((u) => String(u._id) === String(ownerId)) };
}

function assertNotPlatformAccount(users: Array<{ platformRole?: string | null }>): void {
  if (users.some((u) => u.platformRole)) throw Errors.forbidden("This is a platform account and cannot be changed here");
}

function audit(req: Request, organizationId: string, action: string, details: string) {
  const auth = req.auth!;
  return recordAudit(
    { organizationId, userId: auth.userId, userName: auth.name, userRole: auth.role, ipAddress: req.ip, requestId: req.requestId },
    { action, resourceType: "organization", resourceId: organizationId, details }
  );
}

export async function updateContact(req: Request, res: Response) {
  const body = z
    .object({
      email: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
      mobile: z.string().trim().max(32),
    })
    .parse(req.body);
  const { id, users, owner } = await loadCustomer(req);
  assertNotPlatformAccount(users);
  if (!owner) throw Errors.notFound("Owner account");

  let mobile: string | undefined;
  if (body.mobile) {
    const result = normalizeMobile(body.mobile);
    if (!result.valid) throw Errors.validation(result.error, { mobile: [result.error] });
    mobile = result.e164;
  }
  if (await User.exists({ email: body.email, _id: { $ne: owner._id } })) {
    throw Errors.conflict("Another account already uses this email");
  }
  if (mobile && (await User.exists({ mobile, _id: { $ne: owner._id } }))) {
    throw Errors.conflict("Another account already uses this mobile number");
  }

  // The new address has not been verified by its owner.
  if (owner.email !== body.email) owner.emailVerifiedAt = undefined;
  owner.email = body.email;
  owner.mobile = mobile;
  await owner.save();
  await audit(req, id, "platform.contact_updated", `Owner contact changed to ${body.email}`);
  sendSuccess(req, res, { updated: true });
}

export async function updateStatus(req: Request, res: Response) {
  const { status } = z.object({ status: z.enum(["active", "suspended"]) }).parse(req.body);
  const { id, org, users } = await loadCustomer(req);
  assertNotPlatformAccount(users);
  org.status = status;
  await org.save();
  await audit(req, id, "platform.status_changed", status === "active" ? "Customer activated" : "Customer deactivated");
  sendSuccess(req, res, { status });
}

export async function updatePlan(req: Request, res: Response) {
  const body = z
    .object({
      packageId: objectIdSchema,
      expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose an expiry date"),
      addCredits: z.number().int().min(0).max(100000).default(0),
    })
    .parse(req.body);
  const { id, users } = await loadCustomer(req);
  assertNotPlatformAccount(users);

  const pkg = await Package.findById(body.packageId);
  if (!pkg?.currentPublishedVersionId) throw Errors.notFound("Package");
  // The plan stays valid until the end of the chosen day in India.
  const periodEnd = new Date(`${body.expiresOn}T23:59:59+05:30`);
  if (Number.isNaN(periodEnd.getTime())) throw Errors.validation("Choose an expiry date");

  const current = await SubscriptionEntitlementSnapshot.findOne({ organizationId: id });
  // Changing only the date or credits keeps what the customer actually paid for.
  const samePackage = String(current?.packageId) === body.packageId;
  const existing = await Subscription.findOne({ organizationId: id });
  const startsNow = !existing || !samePackage || existing.status === "pending_payment";

  const sub = await Subscription.findOneAndUpdate(
    { organizationId: id },
    {
      $set: {
        status: "active",
        currentPeriodEnd: periodEnd,
        ...(startsNow ? { currentPeriodStart: new Date() } : {}),
        ...(samePackage ? {} : { source: "admin_grant" }),
      },
      $setOnInsert: { organizationId: id, plan: "starter" },
    },
    { upsert: true, new: true }
  );
  if (!samePackage) {
    await createEntitlementSnapshot(id, sub.id as string, String(pkg.currentPublishedVersionId), {
      purchasePricePaise: 0,
      discountPaise: 0,
      taxPaise: 0,
    });
  }
  if (body.addCredits > 0) {
    await allocateCredits(id, body.addCredits, "PROMOTIONAL_ALLOCATION", `platform_plan_${id}_${req.requestId}`, {
      subscriptionId: sub.id as string,
      reference: `Platform owner (${pkg.code})`,
      actorUserId: req.auth!.userId,
    });
  }
  await audit(req, id, "platform.plan_updated", `${pkg.name} until ${body.expiresOn}, ${body.addCredits} credits added`);
  sendSuccess(req, res, { updated: true });
}

/** Permanently removes the customer's logins and event data. */
export async function deleteCustomer(req: Request, res: Response) {
  const { confirmName } = z.object({ confirmName: z.string() }).parse(req.body);
  const { id, org, users } = await loadCustomer(req);
  assertNotPlatformAccount(users);
  if (id === req.tenant?.organizationId) {
    throw Errors.validation("You are currently working in this organization. Switch to another one first.");
  }
  if (confirmName.trim() !== org.name) {
    throw Errors.validation("The name does not match", { confirmName: ["The name does not match"] });
  }

  await audit(req, id, "platform.customer_deleted", `Deleted customer ${org.name}`);

  // People who also belong to another organization keep their login.
  const shared = await Membership.find({ userId: { $in: users.map((u) => u._id) }, organizationId: { $ne: id } })
    .setOptions(CROSS_TENANT)
    .distinct("userId");
  const keep = new Set(shared.map(String));
  const removeIds = users.filter((u) => !keep.has(String(u._id))).map((u) => u._id);

  for (const model of Object.values(mongoose.models)) {
    if (KEPT_ON_DELETE.has(model.modelName) || !model.schema.path("organizationId")) continue;
    await model.deleteMany({ organizationId: org._id }).setOptions(CROSS_TENANT);
  }
  await RefreshToken.deleteMany({ userId: { $in: removeIds } });
  await User.deleteMany({ _id: { $in: removeIds } });
  await org.deleteOne();

  logger.warn({ organizationId: id, by: req.auth!.userId, users: removeIds.length }, "Customer deleted by platform owner");
  sendSuccess(req, res, { deleted: true });
}
