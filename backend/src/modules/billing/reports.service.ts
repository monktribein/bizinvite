import { CROSS_TENANT } from "../../common/utils/model";
import { CreditWallet } from "./credit.model";
import { CommissionRecord, ServiceRequest } from "./lifecycle.model";
import { Subscription } from "./model";
import { Order, Refund } from "./order.model";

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
