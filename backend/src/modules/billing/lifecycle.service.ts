import { Errors } from "../../common/errors/app-error";
import { CROSS_TENANT } from "../../common/utils/model";
import { allocateCredits } from "./credit.service";
import { createEntitlementSnapshot } from "./entitlements.service";
import { Coupon, ServiceRequest, SubscriptionUpgrade } from "./lifecycle.model";
import { Subscription } from "./model";
import { Package, PackageVersion, SubscriptionEntitlementSnapshot } from "./package.model";

export async function previewUpgrade(organizationId: string, toPackageId: string) {
  const sub = await Subscription.findOne({ organizationId });
  if (!sub || sub.status !== "active") throw Errors.forbidden("Active subscription required to upgrade.");

  const snapshot = await SubscriptionEntitlementSnapshot.findOne({ subscriptionId: sub._id });
  if (!snapshot || !snapshot.packageId) throw Errors.validation("INVALID_UPGRADE: No upgradable package snapshot found.");

  const [fromPkg, toPkg] = await Promise.all([
    Package.findById(snapshot.packageId),
    Package.findOne({ _id: toPackageId, status: "active", publicVisibility: true }),
  ]);
  if (!fromPkg || !toPkg || !toPkg.currentPublishedVersionId) throw Errors.notFound("Package");
  if (fromPkg.categoryCode !== toPkg.categoryCode) {
    throw Errors.validation("INVALID_UPGRADE: Upgrades are only permitted within the same package category.");
  }

  const toVer = await PackageVersion.findById(toPkg.currentPublishedVersionId);
  if (!toVer) throw Errors.notFound("PackageVersion");

  const basePaidPaise = snapshot.purchasePricePaise ?? 0;
  if (toVer.sellingPricePaise <= basePaidPaise) {
    throw Errors.validation("INVALID_UPGRADE: Target package must be a higher tier than your current package.");
  }

  const upgradeSubtotalPaise = Math.max(0, toVer.sellingPricePaise - basePaidPaise);
  const taxPaise = Math.round((upgradeSubtotalPaise * (toVer.gstPercent ?? 18)) / 100);
  const oldIncludedCredits = snapshot.limits?.includedWhatsAppCredits ?? 0;
  const newIncludedCredits = toVer.limits?.includedWhatsAppCredits ?? 0;
  const creditsDelta = Math.max(0, newIncludedCredits - oldIncludedCredits);

  return {
    fromPackageCode: fromPkg.code,
    toPackageCode: toPkg.code,
    toPackageName: toPkg.name,
    basePaidPaise,
    upgradeSubtotalPaise,
    taxPaise,
    totalPayablePaise: upgradeSubtotalPaise + taxPaise,
    creditsDelta,
  };
}

export async function executeUpgrade(organizationId: string, toPackageId: string, userId: string) {
  const preview = await previewUpgrade(organizationId, toPackageId);
  const sub = await Subscription.findOne({ organizationId });
  const snapshot = await SubscriptionEntitlementSnapshot.findOne({ subscriptionId: sub!._id });
  const toPkg = await Package.findById(toPackageId);
  const toVer = await PackageVersion.findById(toPkg!.currentPublishedVersionId);

  const days =
    toVer!.validityUnit === "years"
      ? toVer!.validityValue * 365
      : toVer!.validityUnit === "months"
        ? toVer!.validityValue * 30
        : toVer!.validityValue;

  const baseStart = sub!.currentPeriodStart ?? new Date();
  const candidateExpiry = new Date(baseStart.getTime() + days * 86400000);
  const prevExpiry = sub!.currentPeriodEnd;
  const newExpiry = prevExpiry && prevExpiry > candidateExpiry ? prevExpiry : candidateExpiry;

  const fromPackageId = snapshot!.packageId!;
  const fromVersionId = snapshot!.packageVersionId!;

  sub!.planId = toPkg!._id;
  sub!.currentPeriodEnd = newExpiry;
  await sub!.save();

  await createEntitlementSnapshot(organizationId, sub!.id as string, toVer!.id as string, {
    purchasePricePaise: toVer!.sellingPricePaise,
    discountPaise: 0,
    taxPaise: preview.taxPaise,
  });

  if (preview.creditsDelta > 0) {
    await allocateCredits(
      organizationId,
      preview.creditsDelta,
      "PACKAGE_ALLOCATION",
      `upgrade_${sub!.id}_${toVer!.id}_${Date.now()}`,
      { subscriptionId: sub!.id as string, reference: `Upgrade ${preview.fromPackageCode} -> ${preview.toPackageCode}`, actorUserId: userId }
    );
  }

  const upgradeRecord = await SubscriptionUpgrade.create({
    organizationId,
    subscriptionId: sub!._id,
    fromPackageId,
    toPackageId: toPkg!._id,
    fromVersionId,
    toVersionId: toVer!._id,
    upgradeAmountPaise: preview.totalPayablePaise,
    creditsDeltaGranted: preview.creditsDelta,
    previousExpiryAt: prevExpiry,
    newExpiryAt: newExpiry,
  });

  return { upgrade: upgradeRecord.toJSON(), preview, newExpiryAt: newExpiry };
}

export async function renewSubscription(organizationId: string, extendDays = 30) {
  const sub = await Subscription.findOne({ organizationId });
  if (!sub) throw Errors.notFound("Subscription");

  const now = new Date();
  const base = sub.status === "active" && sub.currentPeriodEnd && sub.currentPeriodEnd > now ? sub.currentPeriodEnd : now;
  sub.currentPeriodEnd = new Date(base.getTime() + extendDays * 86400000);
  sub.status = "active";
  await sub.save();
  return sub.toJSON();
}

export async function validateCoupon(code: string, subtotalPaise: number, categoryCode?: string) {
  const now = new Date();
  const coupon = await Coupon.findOne({ code: code.toUpperCase().trim(), isActive: true });
  if (!coupon) throw Errors.validation("COUPON_INVALID: Coupon code not found.");
  if (coupon.startsAt > now || coupon.expiresAt < now) {
    throw Errors.validation("COUPON_INVALID: Coupon is expired or not yet active.");
  }
  if (coupon.maxTotalRedemptions && coupon.redemptionsCount >= coupon.maxTotalRedemptions) {
    throw Errors.validation("COUPON_INVALID: Coupon redemption limit reached.");
  }
  if (subtotalPaise < coupon.minOrderPaise) {
    throw Errors.validation("COUPON_INVALID: Order amount is below minimum required for this coupon.");
  }
  if (categoryCode && coupon.eligibleCategoryCodes.length > 0 && !coupon.eligibleCategoryCodes.includes(categoryCode.toUpperCase())) {
    throw Errors.validation("COUPON_INVALID: Coupon is not valid for this package category.");
  }

  let discountPaise =
    coupon.discountType === "fixed_paise"
      ? coupon.discountValue
      : Math.round((subtotalPaise * coupon.discountValue) / 100);
  if (coupon.maxDiscountPaise && discountPaise > coupon.maxDiscountPaise) {
    discountPaise = coupon.maxDiscountPaise;
  }
  discountPaise = Math.min(discountPaise, subtotalPaise);

  return { valid: true, code: coupon.code, discountPaise };
}

export async function createCoupon(input: {
  code: string;
  discountType: "fixed_paise" | "percentage";
  discountValue: number;
  maxDiscountPaise?: number;
  minOrderPaise?: number;
  eligibleCategoryCodes?: string[];
  maxTotalRedemptions?: number;
  startsAt: Date;
  expiresAt: Date;
}) {
  const coupon = await Coupon.create({ ...input, code: input.code.toUpperCase().trim() });
  return coupon.toJSON();
}

export async function createServiceRequest(organizationId: string, serviceCode: string, serviceName: string, notes?: string) {
  const reqDoc = await ServiceRequest.create({ organizationId, serviceCode, serviceName, notes, status: "pending" });
  return reqDoc.toJSON();
}

/** Idempotent background job: expires subscriptions past currentPeriodEnd. */
export async function runSubscriptionExpiryJob(now = new Date()): Promise<number> {
  const res = await Subscription.updateMany(
    { status: "active", currentPeriodEnd: { $lt: now } },
    { $set: { status: "expired" } }
  ).setOptions(CROSS_TENANT);
  return res.modifiedCount;
}

/** Idempotent background job: disables expired coupons. */
export async function runPromotionExpiryJob(now = new Date()): Promise<number> {
  const res = await Coupon.updateMany(
    { isActive: true, expiresAt: { $lt: now } },
    { $set: { isActive: false } }
  );
  return res.modifiedCount;
}
