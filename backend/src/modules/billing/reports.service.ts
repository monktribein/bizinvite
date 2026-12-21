import { env } from "../../config/env";
import { Errors } from "../../common/errors/app-error";
import { CROSS_TENANT } from "../../common/utils/model";
import { Organization } from "../organizations/model";
import { CreditWallet } from "./credit.model";
import { allocateCredits } from "./credit.service";
import { createEntitlementSnapshot } from "./entitlements.service";
import { CommissionRecord, ServiceRequest } from "./lifecycle.model";
import { Subscription } from "./model";
import { Order, Refund } from "./order.model";
import { Package, SubscriptionEntitlementSnapshot } from "./package.model";

export async function getCommercialReport(filters?: { from?: Date; to?: Date }) {
  const dateFilter: Record<string, unknown> = {};
  if (filters?.from || filters?.to) {
    dateFilter.createdAt = {
      ...(filters.from ? { $gte: filters.from } : {}),
      ...(filters.to ? { $lte: filters.to } : {}),
    };
  }

  const [orders, refunds, subs, wallets, commissions, serviceReqs] = await Promise.all([
    Order.find({ ...dateFilter, status: "PAID" }).setOptions(CROSS_TENANT).lean(),
    Refund.find(dateFilter).setOptions(CROSS_TENANT).lean(),
    Subscription.find().setOptions(CROSS_TENANT).lean(),
    CreditWallet.find().setOptions(CROSS_TENANT).lean(),
    CommissionRecord.find(dateFilter).setOptions(CROSS_TENANT).lean(),
    ServiceRequest.find({ status: { $in: ["pending", "assigned", "in_progress"] } })
      .setOptions(CROSS_TENANT)
      .countDocuments(),
  ]);

  const totalRevenuePaise = orders.reduce((s, o) => s + (o.totalPaise ?? 0), 0);
  const taxPaise = orders.reduce((s, o) => s + (o.taxPaise ?? 0), 0);
  const discountPaise = orders.reduce((s, o) => s + (o.discountPaise ?? 0), 0);
  const refundPaise = refunds.reduce((s, r) => s + (r.amountPaise ?? 0), 0);

  const creditsAllocated = wallets.reduce(
    (s, w) => s + (w.includedCredits ?? 0) + (w.purchasedCredits ?? 0) + (w.promotionalCredits ?? 0),
    0
  );
  const creditsConsumed = wallets.reduce((s, w) => s + (w.consumedCredits ?? 0), 0);
  const outstandingReservations = wallets.reduce((s, w) => s + (w.reservedCredits ?? 0), 0);

  return {
    totalPackagePurchases: orders.filter((o) => o.orderType === "package_purchase").length,
    activeSubscriptions: subs.filter((s) => s.status === "active").length,
    expiredSubscriptions: subs.filter((s) => s.status === "expired").length,
    totalRevenuePaise,
    taxPaise,
    discountPaise,
    refundPaise,
    creditsAllocated,
    creditsConsumed,
    outstandingReservations,
    referralCommissionPayablePaise: commissions
      .filter((c) => c.status === "PAYABLE" || c.status === "APPROVED")
      .reduce((s, c) => s + (c.commissionAmountPaise ?? 0), 0),
    openServiceRequests: serviceReqs,
  };
}

export async function exportCommercialReportCsv() {
  const report = await getCommercialReport();
  const rows = [
    ["Metric", "Value"],
    ["Total Package Purchases", String(report.totalPackagePurchases)],
    ["Active Subscriptions", String(report.activeSubscriptions)],
    ["Expired Subscriptions", String(report.expiredSubscriptions)],
    ["Total Revenue (Paise)", String(report.totalRevenuePaise)],
    ["GST Tax (Paise)", String(report.taxPaise)],
    ["Discounts (Paise)", String(report.discountPaise)],
    ["Refunds (Paise)", String(report.refundPaise)],
    ["Credits Allocated", String(report.creditsAllocated)],
    ["Credits Consumed", String(report.creditsConsumed)],
    ["Outstanding Reservations", String(report.outstandingReservations)],
    ["Open Service Requests", String(report.openServiceRequests)],
  ];
  return rows.map((r) => r.join(",")).join("\n");
}

export async function listAdminOrganizations() {
  const [orgs, subs, wallets, snapshots] = await Promise.all([
    Organization.find().sort({ createdAt: -1 }).limit(100).lean(),
    Subscription.find().setOptions(CROSS_TENANT).lean(),
    CreditWallet.find().setOptions(CROSS_TENANT).lean(),
    SubscriptionEntitlementSnapshot.find().lean(),
  ]);

  const subByOrg = new Map(subs.map((s) => [String(s.organizationId), s]));
  const walletByOrg = new Map(wallets.map((w) => [String(w.organizationId), w]));
  const snapByOrg = new Map(snapshots.map((sn) => [String(sn.organizationId), sn]));

  return orgs.map((o) => {
    const id = String(o._id);
    const sub = subByOrg.get(id);
    const wallet = walletByOrg.get(id);
    const snap = snapByOrg.get(id);
    return {
      id,
      name: o.name,
      slug: o.slug,
      subscriptionStatus: sub?.status ?? "none",
      subscriptionSource: sub?.source ?? "none",
      packageCode: snap?.packageCode ?? null,
      packageName: snap?.packageName ?? null,
      availableCredits: wallet?.availableBalance ?? 0,
      grantedFeatures: snap?.grantedFeatures ?? [],
      revokedFeatures: snap?.revokedFeatures ?? [],
    };
  });
}

export async function grantTestPlanToOrg(
  organizationId: string,
  adminUserId: string,
  input: { packageCode?: string; testCredits?: number; validityDays?: number }
) {
  if (env.NODE_ENV === "production" && env.ENABLE_TEST_BILLING_BYPASS !== "true") {
    throw Errors.forbidden("Test billing bypass is disabled in production.");
  }

  const org = await Organization.findById(organizationId);
  if (!org) throw Errors.notFound("Organization");

  const pkg = await Package.findOne({ code: (input.packageCode || "WED-03").toUpperCase() });
  if (!pkg || !pkg.currentPublishedVersionId) throw Errors.notFound("Package");

  const now = new Date();
  const days = input.validityDays ?? 30;
  const periodEnd = new Date(now.getTime() + days * 86400000);

  const sub = await Subscription.findOneAndUpdate(
    { organizationId },
    {
      $set: {
        planId: pkg._id,
        status: "active",
        source: "test_bypass",
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
      $setOnInsert: { organizationId, plan: "starter" },
    },
    { upsert: true, new: true }
  );

  await createEntitlementSnapshot(organizationId, sub.id as string, String(pkg.currentPublishedVersionId), {
    purchasePricePaise: 0,
    discountPaise: 0,
    taxPaise: 0,
  });

  const credits = input.testCredits ?? 25;
  if (credits > 0) {
    await allocateCredits(
      organizationId,
      credits,
      "PROMOTIONAL_ALLOCATION",
      `test_bypass_${organizationId}_${Date.now()}`,
      { subscriptionId: sub.id as string, reference: `Test Bypass (${pkg.code})`, actorUserId: adminUserId }
    );
  }

  return { organizationId, packageCode: pkg.code, status: sub.status, source: sub.source, creditsGranted: credits };
}

export async function updateOrgFeatureOverrides(
  organizationId: string,
  input: { grantedFeatures?: string[]; revokedFeatures?: string[] }
) {
  const snap = await SubscriptionEntitlementSnapshot.findOneAndUpdate(
    { organizationId },
    {
      $set: {
        ...(input.grantedFeatures ? { grantedFeatures: input.grantedFeatures.map((f) => f.toUpperCase()) } : {}),
        ...(input.revokedFeatures ? { revokedFeatures: input.revokedFeatures.map((f) => f.toUpperCase()) } : {}),
      },
    },
    { new: true }
  );
  if (!snap) throw Errors.notFound("SubscriptionEntitlementSnapshot");
  return snap.toJSON();
}
