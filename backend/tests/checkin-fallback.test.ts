import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { AuditLog } from "../src/modules/audit/model";
import { CheckIn } from "../src/modules/check-ins/model";
import { CheckInOtp } from "../src/modules/check-ins/otp.model";
import * as whatsappClient from "../src/modules/conversations/whatsapp.client";
import { Guest } from "../src/modules/guests/model";
import { EventSession } from "../src/modules/sessions/model";
import {
  app,
  createEvent,
  createGuest,
  createUser,
  login,
  PASSWORD,
  setupTenant,
  useTestDatabase,
} from "./helpers";

function postAs(token: string, url: string, body: object) {
  return request(app).post(url).set("Authorization", `Bearer ${token}`).send(body);
}

useTestDatabase();

describe("Phase 12: check-in fallback flow (QR -> OTP -> Manual Override)", () => {
  it("admits via QR per function, refuses duplicate with original details, and blocks uninvited functions", async () => {
    const t = await setupTenant();
    const event = await createEvent(t, { name: "Phase 12 Gala" });
    const s1 = await EventSession.create({
      organizationId: t.org.id,
      eventId: event.id,
      name: "Mehendi",
      startTime: new Date(),
      endTime: new Date(Date.now() + 3600_000),
    });
    const s2 = await EventSession.create({
      organizationId: t.org.id,
      eventId: event.id,
      name: "Reception",
      startTime: new Date(Date.now() + 7200_000),
      endTime: new Date(Date.now() + 10800_000),
    });

    const guest = await createGuest(t, event.id, {
      allowedCompanions: 2,
      invitedSessionIds: [s1.id],
    });
    await t.api.patch(`/api/v1/rsvps/${guest.id}`, { status: "attending", count: 1 });
    await t.api.post("/api/v1/passes/generate", { eventId: event.id });
    const passesRes = await t.api.get(`/api/v1/passes?eventId=${event.id}`);
    const pass = passesRes.body.data[0];

    // Uninvited function is refused
    const uninvited = await t.api.post("/api/v1/check-ins/scan", {
      qrData: pass.signedToken,
      gateId: "gate_a",
      paxCount: 1,
      eventId: event.id,
      functionId: s2.id,
    });
    expect(uninvited.status).toBe(200);
    expect(uninvited.body.data.success).toBe(false);
    expect(uninvited.body.data.reason).toBe("NOT_INVITED_TO_FUNCTION");

    // Invited function admits with method "qr"
    const first = await t.api.post("/api/v1/check-ins/scan", {
      qrData: pass.signedToken,
      gateId: "gate_a",
      paxCount: 2,
      eventId: event.id,
      functionId: s1.id,
    });
    expect(first.status).toBe(200);
    expect(first.body.data.success).toBe(true);
    expect(first.body.data.record.method).toBe("qr");
    expect(first.body.data.record.paxAdmitted).toBe(2);

    // Repeat scan for same function returns duplicate with original method & gate
    const second = await t.api.post("/api/v1/check-ins/scan", {
      qrData: pass.signedToken,
      gateId: "gate_b",
      paxCount: 1,
      eventId: event.id,
      functionId: s1.id,
    });
    expect(second.status).toBe(200);
    expect(second.body.data.success).toBe(false);
    expect(second.body.data.isDuplicate).toBe(true);
    expect(second.body.data.guest.previousMethod).toBe("qr");
    expect(second.body.data.guest.previousGate).toBe("gate_a");
  });

  it("handles OTP send/verify, hashed storage, 3-attempt lock, expiry, resend cap, and opted-out fallback", async () => {
    const t = await setupTenant();
    const event = await createEvent(t, { name: "OTP Event" });
    const s1 = await EventSession.create({
      organizationId: t.org.id,
      eventId: event.id,
      name: "Sangeet",
      startTime: new Date(),
      endTime: new Date(Date.now() + 3600_000),
    });

    const guest = await createGuest(t, event.id, { name: "OTP Guest", mobile: "+919894000001", allowedCompanions: 1 });
    const optedOutGuest = await createGuest(t, event.id, { name: "Opted Out", mobile: "+919894000002" });
    await Guest.updateOne({ organizationId: t.org.id, mobile: "+919894000002" }, { $set: { optedOut: true } });

    // Opted-out guest is routed to manual path
    const optOutSend = await t.api.post("/api/v1/check-ins/otp/send", {
      eventId: event.id,
      guestId: optedOutGuest.id,
      functionId: s1.id,
    });
    expect(optOutSend.status).toBe(200);
    expect(optOutSend.body.data.sent).toBe(false);
    expect(optOutSend.body.data.fallbackToManual).toBe(true);

    // Capture OTP sent via WhatsApp mock
    let capturedOtp = "";
    const spy = vi.spyOn(whatsappClient, "sendTemplateMessage").mockImplementation(async (input) => {
      const bodyComp = input.components.find((c) => c.type === "body");
      capturedOtp = String(bodyComp?.parameters?.[0]?.text ?? "");
      return { waMessageId: `mock.${Date.now()}`, dryRun: true };
    });

    try {
      const send1 = await t.api.post("/api/v1/check-ins/otp/send", {
        eventId: event.id,
        guestId: guest.id,
        functionId: s1.id,
        deviceLabel: "Tablet-1",
      });
      expect(send1.status).toBe(200);
      expect(send1.body.data.sent).toBe(true);
      expect(capturedOtp).toMatch(/^\d{6}$/);
      expect(JSON.stringify(send1.body)).not.toContain(capturedOtp);

      // OTP is stored hashed and never in audit logs
      const otpRecord = await CheckInOtp.findOne({ organizationId: t.org.id, eventGuestId: guest.id });
      expect(otpRecord).toBeTruthy();
      expect(otpRecord!.otpHash).not.toBe(capturedOtp);
      expect(otpRecord!.otpHash).toHaveLength(64);
      const audits = await AuditLog.find({ organizationId: t.org.id });
      expect(JSON.stringify(audits)).not.toContain(capturedOtp);

      // Wrong code 3 times locks
      for (let i = 0; i < 2; i++) {
        const bad = await t.api.post("/api/v1/check-ins/otp/verify", {
          eventId: event.id,
          guestId: guest.id,
          code: "000000",
          gateId: "main_gate",
          paxCount: 1,
          functionId: s1.id,
        });
        expect(bad.body.data.success).toBe(false);
        expect(bad.body.data.reason).toBe("OTP_INVALID");
      }
      const locked = await t.api.post("/api/v1/check-ins/otp/verify", {
        eventId: event.id,
        guestId: guest.id,
        code: "000000",
        gateId: "main_gate",
        paxCount: 1,
        functionId: s1.id,
      });
      expect(locked.body.data.reason).toBe("OTP_LOCKED");

      // Resend #2 & expire check
      await t.api.post("/api/v1/check-ins/otp/send", { eventId: event.id, guestId: guest.id, functionId: s1.id });
      await CheckInOtp.updateMany({ organizationId: t.org.id, eventGuestId: guest.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      const expired = await t.api.post("/api/v1/check-ins/otp/verify", {
        eventId: event.id,
        guestId: guest.id,
        code: capturedOtp,
        gateId: "main_gate",
        paxCount: 1,
        functionId: s1.id,
      });
      expect(expired.body.data.reason).toBe("OTP_EXPIRED");

      // Resend #3 & valid verify admits with method "otp"
      await t.api.post("/api/v1/check-ins/otp/send", { eventId: event.id, guestId: guest.id, functionId: s1.id });
      const ok = await t.api.post("/api/v1/check-ins/otp/verify", {
        eventId: event.id,
        guestId: guest.id,
        code: capturedOtp,
        gateId: "main_gate",
        paxCount: 2,
        functionId: s1.id,
      });
      expect(ok.status).toBe(200);
      expect(ok.body.data.success).toBe(true);
      expect(ok.body.data.record.method).toBe("otp");

      // 4th send within an hour is rate-limited (429)
      const send4 = await t.api.post("/api/v1/check-ins/otp/send", {
        eventId: event.id,
        guestId: guest.id,
        functionId: s1.id,
      });
      expect(send4.status).toBe(429);
    } finally {
      spy.mockRestore();
    }
  });

  it("enforces manual override reason, configurable supervisor threshold, permissions, cross-tenant, and concurrency", async () => {
    const t = await setupTenant();
    const otherOrg = await setupTenant();
    const event = await createEvent(t, {
      name: "Override Event",
      checkInConfig: { manualApprovalEnabled: true, manualApprovalPartyThreshold: 2, activeGates: ["Main Gate", "VIP Gate"] },
    });
    const s1 = await EventSession.create({
      organizationId: t.org.id,
      eventId: event.id,
      name: "Haldi",
      startTime: new Date(),
      endTime: new Date(Date.now() + 3600_000),
    });

    const gateUser = await createUser(t.org.id, "CHECK_IN_EXECUTIVE", { email: "gate@org.test" });
    const gateStaff = await login(gateUser.email, t.org.id);
    const viewerUser = await createUser(t.org.id, "READ_ONLY_VIEWER", { email: "viewer@org.test" });
    const viewer = await login(viewerUser.email, t.org.id);
    const guest1 = await createGuest(t, event.id, { name: "Large Party", mobile: "+919894000010", allowedCompanions: 4 });
    const guest2 = await createGuest(t, event.id, { name: "Race Guest", mobile: "+919894000011", allowedCompanions: 1 });

    // Role without checkin:perform is refused
    const viewerRes = await postAs(viewer.tokens.accessToken, "/api/v1/check-ins/manual", {
      guestId: guest1.id,
      gateId: "main_gate",
      paxCount: 1,
      reason: "qr_missing",
    });
    expect(viewerRes.status).toBe(403);

    // Cross-tenant is refused
    const crossRes = await otherOrg.api.post("/api/v1/check-ins/otp/send", {
      eventId: event.id,
      guestId: guest1.id,
    });
    expect(crossRes.status).toBe(404);

    // Invalid reason fails validation (400)
    const invalidReason = await postAs(gateStaff.tokens.accessToken, "/api/v1/check-ins/manual", {
      guestId: guest1.id,
      gateId: "main_gate",
      paxCount: 1,
      reason: "invalid_reason_xyz",
    });
    expect(invalidReason.status).toBe(422);

    // Above threshold (3 > 2) without supervisor or with non-supervisor credentials fails (403)
    const noSupervisor = await postAs(gateStaff.tokens.accessToken, "/api/v1/check-ins/manual", {
      guestId: guest1.id,
      gateId: "main_gate",
      paxCount: 3,
      reason: "no_phone_access",
    });
    expect(noSupervisor.status).toBe(403);

    const badSupervisor = await postAs(gateStaff.tokens.accessToken, "/api/v1/check-ins/manual", {
      guestId: guest1.id,
      gateId: "main_gate",
      paxCount: 3,
      reason: "no_phone_access",
      approverEmail: gateUser.email,
      approverPassword: PASSWORD,
    });
    expect(badSupervisor.status).toBe(403);

    // Valid ORGANIZATION_OWNER supervisor approves manual override
    const approved = await postAs(gateStaff.tokens.accessToken, "/api/v1/check-ins/manual", {
      guestId: guest1.id,
      gateId: "main_gate",
      paxCount: 3,
      reason: "no_phone_access",
      functionId: s1.id,
      approverEmail: t.user.email,
      approverPassword: PASSWORD,
    });
    expect(approved.status).toBe(200);
    expect(approved.body.data.success).toBe(true);
    expect(approved.body.data.record.method).toBe("manual");
    expect(approved.body.data.record.approverName).toBe(t.user.name);

    // Report lists manual override and method breakdown
    const report = await t.api.get(`/api/v1/reports/attendance?eventId=${event.id}`);
    expect(report.status).toBe(200);
    expect(report.body.data.byMethod.some((m: { method: string; pax: number }) => m.method === "manual" && m.pax === 3)).toBe(true);
    expect(report.body.data.manualOverrides).toHaveLength(1);
    expect(report.body.data.manualOverrides[0].approverName).toBe(t.user.name);

    // Concurrent check-in attempts at two gates for the same guest & function admit only once
    const [r1, r2] = await Promise.all([
      t.api.post("/api/v1/check-ins/manual", {
        guestId: guest2.id,
        gateId: "main_gate",
        paxCount: 1,
        reason: "qr_missing",
        functionId: s1.id,
      }),
      t.api.post("/api/v1/check-ins/manual", {
        guestId: guest2.id,
        gateId: "vip_gate",
        paxCount: 1,
        reason: "qr_missing",
        functionId: s1.id,
      }),
    ]);
    const successes = [r1, r2].filter((r) => r.body.data?.success === true);
    const duplicates = [r1, r2].filter((r) => r.body.data?.isDuplicate === true);
    expect(successes).toHaveLength(1);
    expect(duplicates).toHaveLength(1);
    const admittedCount = await CheckIn.countDocuments({
      organizationId: t.org.id,
      eventGuestId: guest2.id,
      functionId: s1.id,
      status: "admitted",
    });
    expect(admittedCount).toBe(1);
  });
});
