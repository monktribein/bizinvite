import { Errors } from "../../common/errors/app-error";
import { Event } from "../events/model";
import { EventGuest } from "../guests/model";
import { Plan, Subscription } from "./model";

export interface EffectiveEntitlements {
  status: string;
  isActive: boolean;
  planId?: string;
  planName?: string;
  maxGuests: number | null;
  maxEventDays: number | null;
  maxEvents: number | null;
  features: { video: boolean; voiceCalls: boolean; qrPasses: boolean };
}

/**
 * Resolves the organization's subscription & Plan limits.
 * Organizations without a linked Plan (e.g. legacy/default fixtures) have null numeric caps.
 */
export async function getEntitlements(organizationId: string, now = new Date()): Promise<EffectiveEntitlements> {
  const sub = await Subscription.findOne({ organizationId });
  if (!sub) {
    return {
      status: "active",
      isActive: true,
      maxGuests: null,
      maxEventDays: null,
      maxEvents: null,
      features: { video: true, voiceCalls: true, qrPasses: true },
    };
  }

  const periodValid = sub.currentPeriodEnd ? sub.currentPeriodEnd.getTime() >= now.getTime() : true;
  const effectiveStatus = sub.status === "active" && !periodValid ? "expired" : sub.status;
  const isActive = effectiveStatus === "active" || effectiveStatus === "trialing";

  const plan = sub.planId ? await Plan.findById(sub.planId) : null;
  if (!plan) {
    return {
      status: effectiveStatus,
      isActive,
      maxGuests: null,
      maxEventDays: null,
      maxEvents: null,
      features: { video: true, voiceCalls: true, qrPasses: true },
    };
  }

  return {
    status: effectiveStatus,
    isActive,
    planId: plan.id as string,
    planName: plan.name,
    maxGuests: plan.maxGuests,
    maxEventDays: plan.maxEventDays,
    maxEvents: plan.maxEvents,
    features: {
      video: Boolean(plan.features?.video),
      voiceCalls: Boolean(plan.features?.voiceCalls),
      qrPasses: Boolean(plan.features?.qrPasses ?? true),
    },
  };
}

/** Blocks campaign sending when the organization's subscription is pending_payment or expired. */
export async function assertActiveSubscription(organizationId: string, now = new Date()): Promise<EffectiveEntitlements> {
  const ent = await getEntitlements(organizationId, now);
  if (!ent.isActive) {
    throw Errors.forbidden(
      ent.status === "pending_payment"
        ? "Subscription is pending payment. Activate your plan before sending campaigns."
        : "Subscription has expired. Renew or activate your plan before sending campaigns."
    );
  }
  return ent;
}

/** Enforces maxEvents (on create) and maxEventDays (duration between startDate and endDate). */
export async function assertEventEntitlement(
  organizationId: string,
  startDate: Date,
  endDate: Date,
  options: { checkEventCount?: boolean } = {}
): Promise<void> {
  const ent = await getEntitlements(organizationId);
  if (ent.maxEventDays !== null) {
    const durationDays = Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)));
    if (durationDays > ent.maxEventDays) {
      throw Errors.validation(
        `Your plan (${ent.planName}) allows events up to ${ent.maxEventDays} day(s); this event spans ${durationDays} day(s).`,
        { endDate: [`Exceeds plan limit of ${ent.maxEventDays} event day(s)`] }
      );
    }
  }
  if (options.checkEventCount && ent.maxEvents !== null) {
    const currentCount = await Event.countDocuments({ organizationId, status: { $ne: "cancelled" } });
    if (currentCount >= ent.maxEvents) {
      throw Errors.forbidden(`Your plan (${ent.planName}) allows at most ${ent.maxEvents} active event(s).`);
    }
  }
}

/** Enforces maxGuests per event; returns remaining capacity when limited, or null when unlimited. */
export async function getRemainingGuestCapacity(organizationId: string, eventId: string): Promise<number | null> {
  const ent = await getEntitlements(organizationId);
  if (ent.maxGuests === null) return null;
  const current = await EventGuest.countDocuments({ organizationId, eventId, rsvpStatus: { $ne: "cancelled" } });
  return Math.max(0, ent.maxGuests - current);
}

export async function assertGuestCapacity(organizationId: string, eventId: string, additionalCount = 1): Promise<void> {
  const remaining = await getRemainingGuestCapacity(organizationId, eventId);
  if (remaining !== null && additionalCount > remaining) {
    throw Errors.forbidden(
      remaining === 0
        ? "Guest limit reached for your current plan. Upgrade your plan to add more guests."
        : `Your plan allows only ${remaining} more guest(s) for this event.`
    );
  }
}
