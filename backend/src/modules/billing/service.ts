import { Errors } from "../../common/errors/app-error";
import { logger } from "../../common/utils/logger";
import { currentPeriod } from "../../common/utils/time";
import { slugify } from "../../common/utils/text";
import { Organization } from "../organizations/model";
import { Invoice, Plan, Subscription, UsageRecord } from "./model";

export const USAGE_METRICS = {
  WHATSAPP_MESSAGES: "whatsapp_messages",
} as const;

/**
 * Plan catalogue. Billing is intentionally minimal for the MVP: quotas and an
 * estimated per-message rate. Rates are estimates for display only; actual Meta
 * charges depend on template category and destination country.
 */
export const PLAN_CATALOGUE = {
  starter: { messageQuota: 1000, estimatedRatePerMessageInr: 0.9 },
  growth: { messageQuota: 10000, estimatedRatePerMessageInr: 0.85 },
  enterprise: { messageQuota: 100000, estimatedRatePerMessageInr: 0.8 },
} as const;

type Plan = keyof typeof PLAN_CATALOGUE;

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

export async function ensureSubscription(organizationId: string, plan: Plan = "starter") {
  const existing = await Subscription.findOne({ organizationId });
  if (existing) return existing;
  const now = new Date();
  return Subscription.create({ organizationId, plan, status: "active", currentPeriodStart: now, currentPeriodEnd: addMonths(now, 1) });
}

/** Increments a monthly usage counter. Never throws: usage metering must not block messaging. */
export async function recordUsage(organizationId: string, metric: string, quantity = 1): Promise<void> {
  try {
    await UsageRecord.updateOne(
      { organizationId, period: currentPeriod(), metric },
      { $inc: { quantity } },
      { upsert: true }
    );
  } catch (err) {
    logger.error({ err: (err as Error).message, organizationId, metric }, "Failed to record usage");
  }
}

/** Frontend contract §14 `GET /billing/usage`. */
export async function getUsage(organizationId: string) {
  const org = await Organization.findById(organizationId);
  if (!org) throw Errors.notFound("Organization");
  const plan = (org.plan ?? "starter") as Plan;
  const usage = await UsageRecord.findOne({ organizationId, period: currentPeriod(), metric: USAGE_METRICS.WHATSAPP_MESSAGES });
  const used = usage?.quantity ?? 0;
  const catalogue = PLAN_CATALOGUE[plan];
  return {
    plan,
    tier: org.whatsApp?.tier ?? null,
    period: currentPeriod(),
    /** Billable WhatsApp messages sent this month (Meta bills per delivered template message). */
    conversationsUsedThisMonth: used,
    conversationsQuota: catalogue.messageQuota,
    estimatedSpendInr: Math.round(used * catalogue.estimatedRatePerMessageInr * 100) / 100,
  };
}

export async function getSubscription(organizationId: string) {
  const sub = await ensureSubscription(organizationId);
  return {
    plan: sub.plan,
    status: sub.status,
    currentPeriodStart: sub.currentPeriodStart.toISOString(),
    currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
    renewalDate: sub.cancelAtPeriodEnd ? null : sub.currentPeriodEnd.toISOString(),
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
  };
}

export async function listInvoices(organizationId: string) {
  const invoices = await Invoice.find({ organizationId }).sort({ periodStart: -1 }).limit(24);
  return invoices.map((i) => i.toJSON());
}

export async function ensureDemoPlan() {
  const existing = await Plan.findOne({ slug: "demo-starter" });
  if (existing) return existing;
  return Plan.create({
    name: "Demo Starter",
    slug: "demo-starter",
    price: 0,
    currency: "INR",
    maxGuests: 100,
    maxEventDays: 2,
    maxEvents: 5,
    features: { video: false, voiceCalls: false, qrPasses: true },
    isActive: true,
  });
}

export async function listPlans(includeInactive = false) {
  const query = includeInactive ? {} : { isActive: true };
  const plans = await Plan.find(query).sort({ price: 1, createdAt: 1 });
  return plans.map((p) => p.toJSON());
}

export async function createPlan(input: {
  name: string;
  slug?: string;
  price: number;
  currency?: string;
  maxGuests: number;
  maxEventDays: number;
  maxEvents: number;
  features?: { video?: boolean; voiceCalls?: boolean; qrPasses?: boolean };
  isActive?: boolean;
}) {
  const slug = slugify(input.slug || input.name);
  if (await Plan.exists({ slug })) throw Errors.conflict(`Plan "${slug}" already exists`);
  const plan = await Plan.create({ ...input, slug });
  return plan.toJSON();
}

export async function updatePlan(
  planId: string,
  changes: Partial<{
    name: string;
    price: number;
    currency: string;
    maxGuests: number;
    maxEventDays: number;
    maxEvents: number;
    features: { video?: boolean; voiceCalls?: boolean; qrPasses?: boolean };
    isActive: boolean;
  }>
) {
  const plan = await Plan.findByIdAndUpdate(planId, { $set: changes }, { new: true });
  if (!plan) throw Errors.notFound("Plan");
  return plan.toJSON();
}

export async function setOrganizationSubscriptionStatus(
  organizationId: string,
  status: "pending_payment" | "active" | "expired",
  planId?: string
) {
  const org = await Organization.findById(organizationId);
  if (!org) throw Errors.notFound("Organization");
  if (planId && !(await Plan.exists({ _id: planId }))) throw Errors.notFound("Plan");

  const now = new Date();
  const periodEnd = status === "expired" ? new Date(now.getTime() - 1000) : addMonths(now, 1);
  const sub = await Subscription.findOneAndUpdate(
    { organizationId },
    {
      $set: {
        status,
        ...(planId ? { planId } : {}),
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
      $setOnInsert: { organizationId, plan: "starter" },
    },
    { upsert: true, new: true }
  );
  return sub.toJSON();
}
