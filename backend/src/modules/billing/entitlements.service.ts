import { Types } from "mongoose";
import { Errors } from "../../common/errors/app-error";
import { CheckIn } from "../check-ins/model";
import { Event } from "../events/model";
import { EventGuest } from "../guests/model";
import { EventSession } from "../sessions/model";
import { Membership } from "../users/model";
import { CreditWallet } from "./credit.model";
import { Plan, Subscription } from "./model";
import {
  FeatureMaster,
  Package,
  PackageFeature,
  PackageVersion,
  SubscriptionEntitlementSnapshot,
} from "./package.model";

export interface EffectiveEntitlements {
  status: string;
  isActive: boolean;
  planId?: string;
  planName?: string;
  packageCode?: string;
  versionLabel?: string;
  maxGuests: number | null;
  maxEventDays: number | null;
  maxEvents: number | null;
  maxFunctions: number | null;
  maxOrganizerLogins: number | null;
  enabledFeatureKeys: string[];
  features: { video: boolean; voiceCalls: boolean; qrPasses: boolean };
}

export async function createEntitlementSnapshot(
  organizationId: string,
  subscriptionId: string,
  packageVersionId: string,
  amounts?: { purchasePricePaise?: number; discountPaise?: number; taxPaise?: number }
) {
  const ver = await PackageVersion.findById(packageVersionId);
  if (!ver) throw Errors.notFound("PackageVersion");
  const pkg = await Package.findById(ver.packageId);
  const pfs = await PackageFeature.find({ packageVersionId: ver._id, enabled: true });

  const validityDays =
    ver.validityUnit === "years"
      ? ver.validityValue * 365
      : ver.validityUnit === "months"
        ? ver.validityValue * 30
        : ver.validityValue;

  return SubscriptionEntitlementSnapshot.findOneAndUpdate(
    { subscriptionId },
    {
      $set: {
        organizationId,
        subscriptionId,
        packageId: ver.packageId,
        packageVersionId: ver._id,
        packageCode: pkg?.code,
        packageName: pkg?.name,
        versionLabel: ver.versionLabel,
        purchasePricePaise: amounts?.purchasePricePaise ?? ver.sellingPricePaise,
        discountPaise: amounts?.discountPaise ?? 0,
        taxPaise: amounts?.taxPaise ?? 0,
        limits: {
          maxEvents: ver.limits?.maxEvents ?? 1,
          maxFunctions: ver.limits?.maxFunctions ?? 1,
          maxGuestContacts: ver.limits?.maxGuestContacts ?? 50,
          includedWhatsAppCredits: ver.limits?.includedWhatsAppCredits ?? 0,
          maxOrganizerLogins: ver.limits?.maxOrganizerLogins ?? 1,
          maxTeamMembers: ver.limits?.maxTeamMembers ?? 1,
        },
        enabledFeatureKeys: pfs.map((f) => f.featureKey),
        validityDays,
        commercialTerms: ver.termsAndConditions,
      },
    },
    { upsert: true, new: true }
  );
}

/**
 * Resolves the organization's subscription & entitlements.
 * Prefers immutable SubscriptionEntitlementSnapshot; falls back to legacy Plan.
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
      maxFunctions: null,
      maxOrganizerLogins: null,
      enabledFeatureKeys: [],
      features: { video: true, voiceCalls: true, qrPasses: true },
    };
  }

  const periodValid = sub.currentPeriodEnd ? sub.currentPeriodEnd.getTime() >= now.getTime() : true;
  const effectiveStatus = sub.status === "active" && !periodValid ? "expired" : sub.status;
  const isActive = effectiveStatus === "active" || effectiveStatus === "trialing";

  const snapshot = await SubscriptionEntitlementSnapshot.findOne({ subscriptionId: sub._id });
  if (snapshot) {
    const baseKeys = new Set(snapshot.enabledFeatureKeys ?? []);
    for (const g of snapshot.grantedFeatures ?? []) baseKeys.add(g.toUpperCase());
    for (const r of snapshot.revokedFeatures ?? []) baseKeys.delete(r.toUpperCase());
    const keys = Array.from(baseKeys);
    return {
      status: effectiveStatus,
      isActive,
      planId: snapshot.packageId ? String(snapshot.packageId) : undefined,
      planName: snapshot.packageName ?? undefined,
      packageCode: snapshot.packageCode ?? undefined,
      versionLabel: snapshot.versionLabel ?? undefined,
      maxGuests: (snapshot.limits?.maxGuestContacts ?? 50) < 0 ? null : (snapshot.limits?.maxGuestContacts ?? 50),
      maxEventDays: null,
      maxEvents: (snapshot.limits?.maxEvents ?? 1) < 0 ? null : (snapshot.limits?.maxEvents ?? 1),
      maxFunctions: (snapshot.limits?.maxFunctions ?? 1) < 0 ? null : (snapshot.limits?.maxFunctions ?? 1),
      maxOrganizerLogins:
        (snapshot.limits?.maxOrganizerLogins ?? 1) < 0 ? null : (snapshot.limits?.maxOrganizerLogins ?? 1),
      enabledFeatureKeys: keys,
      features: {
        video: keys.includes("INVITE_VIDEO_PERSONALIZED"),
        voiceCalls: keys.includes("REMINDER_HOST_VOICE"),
        qrPasses: keys.includes("QR_PASS"),
      },
    };
  }

  const plan = sub.planId ? await Plan.findById(sub.planId) : null;
  if (!plan) {
    return {
      status: effectiveStatus,
      isActive,
      maxGuests: null,
      maxEventDays: null,
      maxEvents: null,
      maxFunctions: null,
      maxOrganizerLogins: null,
      enabledFeatureKeys: [],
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
    maxFunctions: null,
    maxOrganizerLogins: null,
    enabledFeatureKeys: [],
    features: {
      video: Boolean(plan.features?.video),
      voiceCalls: Boolean(plan.features?.voiceCalls),
      qrPasses: Boolean(plan.features?.qrPasses ?? true),
    },
  };
}

export async function hasFeatureAccess(organizationId: string, featureKey: string): Promise<{ allowed: boolean; reason?: "PACKAGE_EXPIRED" | "FEATURE_NOT_AVAILABLE" | "FEATURE_NOT_INCLUDED" }> {
  const ent = await getEntitlements(organizationId);
  if (!ent.isActive) return { allowed: false, reason: "PACKAGE_EXPIRED" };

  const master = await FeatureMaster.findOne({ key: featureKey.toUpperCase() });
  if (master && master.developmentStatus !== "AVAILABLE") {
    return { allowed: false, reason: "FEATURE_NOT_AVAILABLE" };
  }

  // Legacy orgs without snapshot retain access
  if (ent.enabledFeatureKeys.length === 0 && !ent.packageCode) {
    return { allowed: true };
  }

  if (!ent.enabledFeatureKeys.includes(featureKey.toUpperCase())) {
    return { allowed: false, reason: "FEATURE_NOT_INCLUDED" };
  }
  return { allowed: true };
}

export async function assertFeatureAccess(organizationId: string, featureKey: string): Promise<void> {
  const check = await hasFeatureAccess(organizationId, featureKey);
  if (!check.allowed) {
    if (check.reason === "PACKAGE_EXPIRED") {
      throw Errors.forbidden("PACKAGE_EXPIRED: Your package has expired. Renew to continue.");
    }
    if (check.reason === "FEATURE_NOT_AVAILABLE") {
      throw Errors.forbidden(`FEATURE_NOT_AVAILABLE: ${featureKey} is not technically available yet.`);
    }
    throw Errors.forbidden(`FEATURE_NOT_INCLUDED: ${featureKey} is not included in your current package.`);
  }
}

/** Blocks campaign sending when the organization's subscription is pending_payment or expired. */
export async function assertActiveSubscription(organizationId: string, now = new Date()): Promise<EffectiveEntitlements> {
  const ent = await getEntitlements(organizationId, now);
  if (!ent.isActive) {
    throw Errors.forbidden(
      ent.status === "pending_payment"
        ? "PACKAGE_REQUIRED: Subscription is pending payment. Activate your plan before sending campaigns."
        : "PACKAGE_EXPIRED: Subscription has expired. Renew or activate your plan before sending campaigns."
    );
  }
  return ent;
}

/** Requires both an active plan and > 0 available credits before creating events or adding guests. */
export async function assertPlanAndCreditsForCreation(organizationId: string, actionLabel: string): Promise<EffectiveEntitlements> {
  const ent = await getEntitlements(organizationId);
  if (!ent.isActive) {
    throw Errors.forbidden(
      ent.status === "pending_payment"
        ? `PACKAGE_REQUIRED: Please buy or activate a plan before ${actionLabel}.`
        : `PACKAGE_EXPIRED: Your plan has expired. Please renew or buy a plan before ${actionLabel}.`
    );
  }
  const wallet = await CreditWallet.findOne({ organizationId }).lean();
  const available = wallet
    ? Math.max(
        0,
        (wallet.includedCredits ?? 0) +
          (wallet.purchasedCredits ?? 0) +
          (wallet.promotionalCredits ?? 0) -
          (wallet.reservedCredits ?? 0) -
          (wallet.consumedCredits ?? 0)
      )
    : 0;
  if (available <= 0) {
    throw Errors.forbidden(
      `CREDITS_REQUIRED: You have 0 available credits. Please buy a plan or add-on credits before ${actionLabel}.`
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
  const ent = options.checkEventCount
    ? await assertPlanAndCreditsForCreation(organizationId, "creating an event")
    : await getEntitlements(organizationId);
  if (ent.maxEventDays !== null) {
    const durationDays = Math.max(1, Math.ceil((endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000)));
    if (durationDays > ent.maxEventDays) {
      throw Errors.validation(
        `EVENT_LIMIT_REACHED: Your plan (${ent.planName}) allows events up to ${ent.maxEventDays} day(s); this event spans ${durationDays} day(s).`,
        { endDate: [`Exceeds plan limit of ${ent.maxEventDays} event day(s)`] }
      );
    }
  }
  if (options.checkEventCount && ent.maxEvents !== null) {
    const currentCount = await Event.countDocuments({ organizationId, status: { $ne: "cancelled" } });
    if (currentCount >= ent.maxEvents) {
      throw Errors.forbidden(`EVENT_LIMIT_REACHED: Your plan (${ent.planName}) allows at most ${ent.maxEvents} active event(s).`);
    }
  }
}

/** Enforces maxFunctions per event. */
export async function getRemainingFunctionCapacity(organizationId: string, eventId: string): Promise<number | null> {
  const ent = await getEntitlements(organizationId);
  if (ent.maxFunctions === null) return null;
  const current = await EventSession.countDocuments({ organizationId, eventId, status: { $ne: "cancelled" } });
  return Math.max(0, ent.maxFunctions - current);
}

export async function assertFunctionCapacity(organizationId: string, eventId: string): Promise<void> {
  await assertActiveSubscription(organizationId);
  const remaining = await getRemainingFunctionCapacity(organizationId, eventId);
  if (remaining !== null && remaining <= 0) {
    throw Errors.forbidden("FUNCTION_LIMIT_REACHED: Function limit reached for your current package.");
  }
}

/** Enforces maxOrganizerLogins per organization. */
export async function getRemainingOrganizerCapacity(organizationId: string): Promise<number | null> {
  const ent = await getEntitlements(organizationId);
  if (ent.maxOrganizerLogins === null) return null;
  const current = await Membership.countDocuments({ organizationId, status: { $ne: "suspended" } });
  return Math.max(0, ent.maxOrganizerLogins - current);
}

export async function assertOrganizerCapacity(organizationId: string): Promise<void> {
  await assertActiveSubscription(organizationId);
  const remaining = await getRemainingOrganizerCapacity(organizationId);
  if (remaining !== null && remaining <= 0) {
    throw Errors.forbidden("USER_LIMIT_REACHED: Organizer login limit reached for your current package.");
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
  await assertPlanAndCreditsForCreation(organizationId, "adding guests");
  const remaining = await getRemainingGuestCapacity(organizationId, eventId);
  if (remaining !== null && additionalCount > remaining) {
    throw Errors.forbidden(
      remaining === 0
        ? "GUEST_LIMIT_REACHED: Guest limit reached for your current plan. Upgrade your plan to add more guests."
        : `GUEST_LIMIT_REACHED: Your plan allows only ${remaining} more guest(s) for this event.`
    );
  }
}

/** Spec §12: Separate metrics for guest contacts vs invited/confirmed/checked-in individuals. */
export async function getGuestContactMetrics(organizationId: string, eventId?: string) {
  const filter: Record<string, unknown> = { organizationId, rsvpStatus: { $ne: "cancelled" } };
  if (eventId) filter.eventId = eventId;

  const [guests, actualAttendees] = await Promise.all([
    EventGuest.find(filter).select("allowedCompanions confirmedCompanions rsvpStatus").lean(),
    CheckIn.countDocuments(eventId ? { organizationId, eventId } : { organizationId }),
  ]);

  let invitedFamilies = 0;
  let totalInvitedIndividuals = 0;
  let confirmedIndividuals = 0;
  for (const g of guests) {
    const size = 1 + (g.allowedCompanions ?? 0);
    if (size > 1) invitedFamilies += 1;
    totalInvitedIndividuals += size;
    if (g.rsvpStatus === "attending") {
      confirmedIndividuals += 1 + (g.confirmedCompanions ?? 0);
    }
  }

  return {
    guestContactsConsumed: guests.length,
    invitedFamilies,
    totalInvitedIndividuals,
    confirmedIndividuals,
    actualAttendees,
  };
}
