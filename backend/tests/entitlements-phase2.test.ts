import { beforeEach, describe, expect, it } from "vitest";
import { Subscription } from "../src/modules/billing/model";
import { Package, PackageVersion } from "../src/modules/billing/package.model";
import { ensurePackageCatalogSeeded, resetPackageSeedCache } from "../src/modules/billing/package.seed";
import {
  assertFeatureAccess,
  assertFunctionCapacity,
  assertOrganizerCapacity,
  createEntitlementSnapshot,
  getEntitlements,
  getGuestContactMetrics,
} from "../src/modules/billing/entitlements.service";
import { Event } from "../src/modules/events/model";
import { EventGuest, Guest } from "../src/modules/guests/model";
import { EventSession } from "../src/modules/sessions/model";
import { setupTenant, useTestDatabase } from "./helpers";

useTestDatabase();

describe("Centralized Entitlement Engine & Counting Rules (Phase 2)", () => {
  beforeEach(() => {
    resetPackageSeedCache();
  });

  it("enforces snapshot feature gates, function limits, organizer limits, and separate guest/family metrics", async () => {
    await ensurePackageCatalogSeeded();
    const owner = await setupTenant("ORGANIZATION_OWNER");

    const freePkg = await Package.findOne({ code: "WED-01" });
    const freeVer = await PackageVersion.findById(freePkg!.currentPublishedVersionId);

    const now = new Date();
    const sub = await Subscription.create({
      organizationId: owner.org.id,
      planId: freePkg!._id,
      status: "active",
      currentPeriodStart: now,
      currentPeriodEnd: new Date(now.getTime() + 15 * 86400000),
    });

    await createEntitlementSnapshot(owner.org.id, sub.id as string, freeVer!.id as string);

    const ent = await getEntitlements(owner.org.id);
    expect(ent.packageCode).toBe("WED-01");
    expect(ent.maxFunctions).toBe(1);
    expect(ent.maxOrganizerLogins).toBe(1);

    // Feature gates: QR_PASS not included in WED-01; INVITE_VIDEO_PERSONALIZED is NOT_AVAILABLE
    await expect(assertFeatureAccess(owner.org.id, "QR_PASS")).rejects.toThrow(/FEATURE_NOT_INCLUDED/);
    await expect(assertFeatureAccess(owner.org.id, "INVITE_VIDEO_PERSONALIZED")).rejects.toThrow(/FEATURE_NOT_AVAILABLE/);
    await expect(assertFeatureAccess(owner.org.id, "EVENT_CREATE")).resolves.toBeUndefined();

    // Organizer limit: 1 owner already exists -> inviting 2nd must fail
    await expect(assertOrganizerCapacity(owner.org.id)).rejects.toThrow(/USER_LIMIT_REACHED/);

    // Function limit: 1 allowed
    const event = await Event.create({
      organizationId: owner.org.id,
      name: "Test Wedding",
      title: "Test Wedding",
      slug: "test-wedding",
      category: "wedding",
      startDate: now,
      endDate: new Date(now.getTime() + 86400000),
      rsvpDeadline: now,
      venue: { name: "Palace", city: "Jaipur" },
      createdBy: owner.user.id,
    });
    await EventSession.create({
      organizationId: owner.org.id,
      eventId: event._id,
      name: "Ceremony",
      startTime: now,
      endTime: new Date(now.getTime() + 3600000),
    });
    await expect(assertFunctionCapacity(owner.org.id, event.id as string)).rejects.toThrow(/FUNCTION_LIMIT_REACHED/);

    // Guest contact vs family member counting
    const guest = await Guest.create({
      organizationId: owner.org.id,
      name: "Mr. Sharma",
      fullName: "Mr. Sharma",
      mobile: "+919876543210",
      mobileNormalized: "+919876543210",
    });
    await EventGuest.create({
      organizationId: owner.org.id,
      eventId: event._id,
      guestId: guest._id,
      name: "Mr. Sharma",
      mobile: "+919876543210",
      allowedCompanions: 4,
      rsvpStatus: "attending",
      confirmedCompanions: 4,
    });

    const metrics = await getGuestContactMetrics(owner.org.id, event.id as string);
    expect(metrics.guestContactsConsumed).toBe(1);
    expect(metrics.invitedFamilies).toBe(1);
    expect(metrics.totalInvitedIndividuals).toBe(5);
    expect(metrics.confirmedIndividuals).toBe(5);
  });
});
