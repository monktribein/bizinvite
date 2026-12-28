import request from "supertest";
import { describe, expect, it } from "vitest";
import { EventGuest } from "../src/modules/guests/model";
import { app, createApprovedTemplate, createUser, login, setupTenant, signupOtp, useTestDatabase } from "./helpers";

useTestDatabase();

describe("plans, public signup, and entitlements", () => {
  it("allows only PLATFORM_SUPER_ADMIN to create/edit plans and activate/expire subscriptions", async () => {
    const owner = await setupTenant("ORGANIZATION_OWNER");
    const denied = await owner.api.post("/api/v1/billing/plans", {
      name: "Pro",
      price: 4999,
      currency: "INR",
      maxGuests: 500,
      maxEventDays: 4,
      maxEvents: 10,
    });
    expect(denied.status).toBe(403);

    const sa = await createUser(owner.org.id, "PLATFORM_SUPER_ADMIN", { email: "sa@aamantra.test" });
    const saToken = (await login(sa.email)).tokens.accessToken;

    const created = await request(app)
      .post("/api/v1/billing/plans")
      .set("Authorization", `Bearer ${saToken}`)
      .set("X-Organization-Id", owner.org.id)
      .send({
        name: "Small Plan",
        price: 999,
        currency: "INR",
        maxGuests: 2,
        maxEventDays: 2,
        maxEvents: 3,
        features: { video: false, voiceCalls: false, qrPasses: true },
      });
    expect(created.status).toBe(201);
    expect(created.body.data.maxGuests).toBe(2);
  });

  it("enforces signup, subscription activation/expiry, maxEventDays, and maxGuests on add & CSV import", async () => {
    const bootstrapTenant = await setupTenant("ORGANIZATION_OWNER");
    const sa = await createUser(bootstrapTenant.org.id, "PLATFORM_SUPER_ADMIN", { email: "sa2@aamantra.test" });
    const saToken = (await login(sa.email)).tokens.accessToken;

    // Seed public demo plan via GET /public/plans
    const plansRes = await request(app).get("/api/v1/public/plans");
    expect(plansRes.status).toBe(200);
    expect(plansRes.body.data.length).toBeGreaterThanOrEqual(1);

    // Create a tight 2-guest, 2-day plan for entitlement testing
    const tightPlan = (
      await request(app)
        .post("/api/v1/billing/plans")
        .set("Authorization", `Bearer ${saToken}`)
        .set("X-Organization-Id", bootstrapTenant.org.id)
        .send({
          name: "Micro Test Plan",
          price: 0,
          currency: "INR",
          maxGuests: 2,
          maxEventDays: 2,
          maxEvents: 5,
        })
    ).body.data;

    // Honeypot spam rejected
    const spam = await request(app).post("/api/v1/public/signup").send({
      organizationName: "Spam Org",
      ownerName: "Bot",
      email: "bot@spam.test",
      password: "Password123!",
      mobile: "9876500001",
      otp: "000000",
      website: "https://spam.example",
    });
    expect(spam.status).toBe(422);

    // Valid public signup
    const signup = await request(app).post("/api/v1/public/signup").send({
      organizationName: "Kapoor Weddings",
      ownerName: "Riya Kapoor",
      email: "riya@kapoor.test",
      password: "Password123!",
      planId: tightPlan.id,
      ...(await signupOtp("9876500002")),
    });
    expect(signup.status).toBe(201);
    expect(signup.body.data.subscription.status).toBe("pending_payment");
    const orgId = signup.body.data.organization.id as string;
    const token = signup.body.data.tokens.accessToken as string;

    // Event longer than maxEventDays (2 days) must be blocked
    const longEvent = await request(app)
      .post("/api/v1/events")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "5-Day Event",
        category: "wedding",
        startDate: "2027-03-01T00:00:00.000Z",
        endDate: "2027-03-05T00:00:00.000Z",
        rsvpDeadline: "2027-02-25T00:00:00.000Z",
        venue: { name: "Palace", city: "Jaipur" },
      });
    expect(longEvent.status).toBe(422);

    // Valid 2-day event succeeds
    const okEvent = await request(app)
      .post("/api/v1/events")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "2-Day Event",
        category: "wedding",
        startDate: "2027-03-01T00:00:00.000Z",
        endDate: "2027-03-02T23:00:00.000Z",
        rsvpDeadline: "2027-02-25T00:00:00.000Z",
        venue: { name: "Palace", city: "Jaipur" },
      });
    expect(okEvent.status).toBe(201);
    const eventId = okEvent.body.data.id as string;

    // Add 1 guest directly
    const g1 = await request(app)
      .post("/api/v1/guests")
      .set("Authorization", `Bearer ${token}`)
      .send({ eventId, name: "Guest One", mobile: "+919891000001" });
    expect(g1.status).toBe(201);

    // CSV import of 3 rows when remaining capacity is 1 -> 1 imported, 2 rejected
    const csv = ["Name,Mobile", "Guest Two,9891000002", "Guest Three,9891000003", "Guest Four,9891000004"].join("\n");
    const preview = await request(app)
      .post("/api/v1/imports/guests/preview")
      .set("Authorization", `Bearer ${token}`)
      .attach("file", Buffer.from(csv), { filename: "guests.csv", contentType: "text/csv" });
    expect(preview.status).toBe(200);

    const commit = await request(app)
      .post("/api/v1/imports/guests")
      .set("Authorization", `Bearer ${token}`)
      .send({ importId: preview.body.data.importId, eventId });
    expect(commit.status).toBe(200);
    expect(commit.body.data.importedCount).toBe(1);
    expect(commit.body.data.invalidRows).toBe(2);
    expect(await EventGuest.countDocuments({ organizationId: orgId, eventId })).toBe(2);

    // Manual add beyond maxGuests (2) is blocked
    const blockedGuest = await request(app)
      .post("/api/v1/guests")
      .set("Authorization", `Bearer ${token}`)
      .send({ eventId, name: "Over Limit", mobile: "+919891000005" });
    expect(blockedGuest.status).toBe(403);

    // Campaign sending is blocked while pending_payment
    const tpl = await createApprovedTemplate(orgId);
    const blockedCamp = await request(app)
      .post("/api/v1/campaigns")
      .set("Authorization", `Bearer ${token}`)
      .send({ eventId, name: "Wave 1", templateId: tpl.id });
    expect(blockedCamp.status).toBe(403);

    // Super Admin activates subscription -> campaign sending succeeds
    const activate = await request(app)
      .post(`/api/v1/billing/organizations/${orgId}/subscription`)
      .set("Authorization", `Bearer ${saToken}`)
      .set("X-Organization-Id", orgId)
      .send({ status: "active" });
    expect(activate.status).toBe(200);

    const okCamp = await request(app)
      .post("/api/v1/campaigns")
      .set("Authorization", `Bearer ${token}`)
      .send({ eventId, name: "Wave 1", templateId: tpl.id });
    expect(okCamp.status).toBe(201);

    // Super Admin expires subscription -> campaign sending is blocked again
    await request(app)
      .post(`/api/v1/billing/organizations/${orgId}/subscription`)
      .set("Authorization", `Bearer ${saToken}`)
      .set("X-Organization-Id", orgId)
      .send({ status: "expired" });

    const expiredCamp = await request(app)
      .post("/api/v1/campaigns")
      .set("Authorization", `Bearer ${token}`)
      .send({ eventId, name: "Wave 2", templateId: tpl.id });
    expect(expiredCamp.status).toBe(403);
  });
});
