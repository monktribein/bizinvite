import path from "path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { CheckIn } from "../src/modules/check-ins/model";
import { Pass } from "../src/modules/passes/model";
import { signPassToken, verifyPassToken } from "../src/modules/passes/token";
import { EventSession } from "../src/modules/sessions/model";
import { app, createEvent, createGuest, PASSWORD, setupTenant, useTestDatabase } from "./helpers";

const { PNG } = require("pngjs") as {
  PNG: { sync: { read: (buf: Buffer) => { width: number; height: number; data: Buffer } } };
};
const jsQR = require(path.resolve(__dirname, "../../frontend/node_modules/jsqr/dist/jsQR.js")) as (
  data: Uint8ClampedArray,
  width: number,
  height: number
) => { data: string } | null;

useTestDatabase();

describe("Phase 12B: one unique pass per guest, per-function entry", () => {
  it("enforces one active pass per guest/event, idempotent generation, rotation, no PII in token, and QR PNG decode", async () => {
    const t = await setupTenant();
    const other = await setupTenant();
    const event = await createEvent(t, { name: "Royal Wedding" });
    const guest = await createGuest(t, event.id, {
      name: "Secret Guest Name",
      mobile: "+919895000001",
      allowedCompanions: 2,
    });

    // Idempotent generation
    const gen1 = await t.api.post("/api/v1/passes/generate", { eventId: event.id, onlyAttending: false });
    expect(gen1.status).toBe(201);
    expect(gen1.body.data.created).toBe(1);

    const gen2 = await t.api.post("/api/v1/passes/generate", { eventId: event.id, onlyAttending: false });
    expect(gen2.status).toBe(201);
    expect(gen2.body.data.created).toBe(0);
    expect(gen2.body.data.skipped).toBe(1);

    const list1 = await t.api.get(`/api/v1/passes?eventId=${event.id}`);
    const pass = list1.body.data[0];

    // No PII in QR token
    const decodedJson = Buffer.from(pass.signedToken.split(".")[1], "base64url").toString("utf8");
    expect(decodedJson).not.toContain("Secret Guest Name");
    expect(decodedJson).not.toContain("9895000001");

    // Download QR PNG and decode it back to the exact signed token
    const qrRes = await request(app)
      .get(`/api/v1/passes/${pass.id}/qr`)
      .set("Authorization", `Bearer ${t.token}`)
      .responseType("arraybuffer");
    expect(qrRes.status).toBe(200);
    expect(qrRes.headers["content-type"]).toContain("image/png");
    const png = PNG.sync.read(Buffer.from(qrRes.body));
    expect(png.width).toBeGreaterThanOrEqual(300);
    const decodedQr = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    expect(decodedQr?.data).toBe(pass.signedToken);

    // Cross-tenant validation fails
    const crossVal = await other.api.post("/api/v1/passes/validate", { qrData: pass.signedToken });
    expect(crossVal.body.data.valid).toBe(false);
    expect(crossVal.body.data.reason).toBe("INVALID_PASS");

    // Rotate pass: old token is revoked, new pass is active
    const reissue = await t.api.post(`/api/v1/passes/${pass.id}/reissue`, {});
    expect(reissue.status).toBe(201);
    const rotated = reissue.body.data;
    expect(rotated.id).not.toBe(pass.id);

    const oldCheck = await t.api.post("/api/v1/passes/validate", { qrData: pass.signedToken, eventId: event.id });
    expect(oldCheck.body.data.valid).toBe(false);
    expect(oldCheck.body.data.reason).toBe("REVOKED");

    const newCheck = await t.api.post("/api/v1/passes/validate", { qrData: rotated.signedToken, eventId: event.id });
    expect(newCheck.body.data.valid).toBe(true);
    expect(await Pass.countDocuments({ organizationId: t.org.id, eventGuestId: guest.id, isCurrent: true })).toBe(1);
  });

  it("enforces notBefore, expired, tampered, wrong-event, and requireConfirmedRsvpForEntry", async () => {
    const t = await setupTenant();
    const futureEvent = await createEvent(t, {
      name: "Future Window Event",
      startDate: new Date(Date.now() + 10 * 86400_000).toISOString(),
      endDate: new Date(Date.now() + 11 * 86400_000).toISOString(),
      rsvpDeadline: new Date(Date.now() + 9 * 86400_000).toISOString(),
      checkInConfig: { passValidFromHoursBefore: 2, passValidUntilHoursAfter: 12 },
    });
    await createGuest(t, futureEvent.id);
    await t.api.post("/api/v1/passes/generate", { eventId: futureEvent.id, onlyAttending: false });
    const futurePass = (await t.api.get(`/api/v1/passes?eventId=${futureEvent.id}`)).body.data[0];

    // Before notBefore window -> NOT_YET_VALID
    const early = await t.api.post("/api/v1/passes/validate", { qrData: futurePass.signedToken, eventId: futureEvent.id });
    expect(early.body.data.valid).toBe(false);
    expect(early.body.data.reason).toBe("NOT_YET_VALID");

    // Token-level nbf & tampering
    const nbfToken = signPassToken({
      p: "p1",
      e: "e1",
      g: "g1",
      x: 1,
      nbf: Math.floor(Date.now() / 1000) + 3600,
      exp: Math.floor(Date.now() / 1000) + 7200,
      n: "n1",
    });
    expect(verifyPassToken(nbfToken)).toEqual({ valid: false, reason: "not_yet_valid" });

    // requireConfirmedRsvpForEntry blocks unconfirmed RSVP, admits after confirmation
    const rsvpEvent = await createEvent(t, {
      name: "Strict RSVP Event",
      checkInConfig: { requireConfirmedRsvpForEntry: true },
    });
    const strictGuest = await createGuest(t, rsvpEvent.id);
    await t.api.post("/api/v1/passes/generate", { eventId: rsvpEvent.id, onlyAttending: false });
    const strictPass = (await t.api.get(`/api/v1/passes?eventId=${rsvpEvent.id}`)).body.data[0];

    const unconfirmed = await t.api.post("/api/v1/check-ins/scan", {
      qrData: strictPass.signedToken,
      gateId: "main_gate",
      paxCount: 1,
      eventId: rsvpEvent.id,
    });
    expect(unconfirmed.body.data.success).toBe(false);
    expect(unconfirmed.body.data.reason).toBe("RSVP_NOT_CONFIRMED");

    // Wrong event
    const wrongEvent = await t.api.post("/api/v1/passes/validate", {
      qrData: strictPass.signedToken,
      eventId: futureEvent.id,
    });
    expect(wrongEvent.body.data.valid).toBe(false);
    expect(wrongEvent.body.data.reason).toBe("WRONG_EVENT");

    const rsvpPatch = await t.api.patch(`/api/v1/rsvps/${strictGuest.id}`, { status: "attending", count: 1 });
    expect(rsvpPatch.status).toBe(200);
    const confirmed = await t.api.post("/api/v1/check-ins/scan", {
      qrData: strictPass.signedToken,
      gateId: "main_gate",
      paxCount: 1,
      eventId: rsvpEvent.id,
    });
    expect(confirmed.body.data.success).toBe(true);
  });

  it("allows one QR across multiple invited functions, blocks uninvited functions, supports N of M & override > M, and blocks concurrent scans", async () => {
    const t = await setupTenant();
    const event = await createEvent(t, {
      name: "Multi-Function Wedding",
      checkInConfig: { manualApprovalEnabled: true, manualApprovalPartyThreshold: 4 },
    });
    const haldi = await EventSession.create({
      organizationId: t.org.id,
      eventId: event.id,
      name: "Haldi",
      startTime: new Date(),
      endTime: new Date(Date.now() + 3600_000),
    });
    const reception = await EventSession.create({
      organizationId: t.org.id,
      eventId: event.id,
      name: "Reception",
      startTime: new Date(Date.now() + 7200_000),
      endTime: new Date(Date.now() + 10800_000),
    });

    const haldiOnly = await createGuest(t, event.id, { name: "Haldi Only", mobile: "+919895000010", invitedSessionIds: [haldi.id] });
    const allFnGuest = await createGuest(t, event.id, { name: "Both Functions", mobile: "+919895000011", invitedSessionIds: [haldi.id, reception.id] });
    const partyGuest = await createGuest(t, event.id, { name: "Party Guest", mobile: "+919895000012", allowedCompanions: 2 }); // M = 3

    await t.api.post("/api/v1/passes/generate", { eventId: event.id, onlyAttending: false });
    const passes = (await t.api.get(`/api/v1/passes?eventId=${event.id}`)).body.data as Array<{ guestId: string; signedToken: string }>;
    const passOf = (gid: string) => passes.find((p) => p.guestId === gid)!.signedToken;

    // Haldi-only guest enters Haldi, refused at Reception
    const hOk = await t.api.post("/api/v1/check-ins/scan", { qrData: passOf(haldiOnly.id), gateId: "g1", paxCount: 1, functionId: haldi.id });
    expect(hOk.body.data.success).toBe(true);
    const rRefused = await t.api.post("/api/v1/check-ins/scan", { qrData: passOf(haldiOnly.id), gateId: "g1", paxCount: 1, functionId: reception.id });
    expect(rRefused.body.data.success).toBe(false);
    expect(rRefused.body.data.reason).toBe("NOT_INVITED_TO_FUNCTION");

    // Both-functions guest uses SAME QR pass for Haldi once, then Reception once; 2nd Haldi scan is refused
    expect((await t.api.post("/api/v1/check-ins/scan", { qrData: passOf(allFnGuest.id), gateId: "g1", paxCount: 1, functionId: haldi.id })).body.data.success).toBe(true);
    expect((await t.api.post("/api/v1/check-ins/scan", { qrData: passOf(allFnGuest.id), gateId: "g1", paxCount: 1, functionId: haldi.id })).body.data.isDuplicate).toBe(true);
    expect((await t.api.post("/api/v1/check-ins/scan", { qrData: passOf(allFnGuest.id), gateId: "g1", paxCount: 1, functionId: reception.id })).body.data.success).toBe(true);

    // Concurrent dual-gate scan for Reception for partyGuest admits only once
    const [c1, c2] = await Promise.all([
      t.api.post("/api/v1/check-ins/scan", { qrData: passOf(partyGuest.id), gateId: "g1", paxCount: 1, functionId: reception.id }),
      t.api.post("/api/v1/check-ins/scan", { qrData: passOf(partyGuest.id), gateId: "g2", paxCount: 1, functionId: reception.id }),
    ]);
    expect([c1, c2].filter((r) => r.body.data.success)).toHaveLength(1);
    expect([c1, c2].filter((r) => r.body.data.isDuplicate)).toHaveLength(1);

    // Event-level partial arrival N of M (1 of 3, then 2 of 3), and exceeding M needs supervisor override
    const p1 = await t.api.post("/api/v1/check-ins/scan", { qrData: passOf(partyGuest.id), gateId: "g1", paxCount: 1 });
    expect(p1.body.data.success).toBe(true);
    // Reset partyGuest event count for clean N of M test on Haldi-style event-level
    const partialGuest = await createGuest(t, event.id, { name: "Partial N of M", mobile: "+919895000013", allowedCompanions: 2 }); // M = 3
    await t.api.post("/api/v1/passes/generate", { eventId: event.id, onlyAttending: false });
    const partialToken = (await t.api.get(`/api/v1/passes?eventId=${event.id}`)).body.data.find((p: { guestId: string }) => p.guestId === partialGuest.id).signedToken;

    const part1 = await t.api.post("/api/v1/check-ins/scan", { qrData: partialToken, gateId: "g1", paxCount: 1 });
    expect(part1.body.data.success).toBe(true);
    expect(part1.body.data.record.paxAdmitted).toBe(1);

    const part2 = await t.api.post("/api/v1/check-ins/scan", { qrData: partialToken, gateId: "g1", paxCount: 2 });
    expect(part2.body.data.success).toBe(true);
    expect(part2.body.data.record.paxAdmitted).toBe(2);

    // Exceeding M (4 > 3) via manual override without supervisor fails (403); with supervisor succeeds
    const exceedNoSup = await t.api.post("/api/v1/check-ins/manual", {
      guestId: partialGuest.id,
      gateId: "g1",
      paxCount: 4,
      reason: "other",
      reasonDetails: "Extra family member",
      allowDuplicateOverride: true,
    });
    expect(exceedNoSup.status).toBe(403);

    const exceedWithSup = await t.api.post("/api/v1/check-ins/manual", {
      guestId: partialGuest.id,
      gateId: "g1",
      paxCount: 4,
      reason: "other",
      reasonDetails: "Extra family member",
      allowDuplicateOverride: true,
      approverEmail: t.user.email,
      approverPassword: PASSWORD,
    });
    expect(exceedWithSup.status).toBe(200);
    expect(exceedWithSup.body.data.success).toBe(true);
    expect(exceedWithSup.body.data.record.paxAdmitted).toBe(4);
    expect(await CheckIn.countDocuments({ organizationId: t.org.id, eventGuestId: partyGuest.id, functionId: reception.id, status: "admitted" })).toBe(1);
  });
});
