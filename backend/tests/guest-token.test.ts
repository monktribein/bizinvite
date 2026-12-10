import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { errorHandler } from "../src/middleware/error-handler";
import { authenticateGuest } from "../src/middleware/guest-auth";
import { issueGuestAccessToken, signGuestToken, verifyGuestToken } from "../src/modules/guests/guest-token";
import { EventGuest } from "../src/modules/guests/model";
import { createEvent, createGuest, setupTenant, useTestDatabase } from "./helpers";

describe("guest token crypto", () => {
  it("signs and verifies a valid token", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    const token = signGuestToken({
      o: "64b000000000000000000001",
      e: "64b000000000000000000002",
      g: "64b000000000000000000003",
      exp: Math.floor(now.getTime() / 1000) + 3600,
      n: "nonce123",
    });
    const res = verifyGuestToken(token, now);
    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.payload.g).toBe("64b000000000000000000003");
    }
  });

  it("rejects tampered and expired tokens", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    const token = signGuestToken({
      o: "64b000000000000000000001",
      e: "64b000000000000000000002",
      g: "64b000000000000000000003",
      exp: Math.floor(now.getTime() / 1000) + 60,
      n: "nonce123",
    });

    const parts = token.split(".");
    const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -1)}X`;
    expect(verifyGuestToken(tampered, now)).toEqual({ valid: false, reason: "bad_signature" });

    const later = new Date("2026-01-01T02:00:00Z");
    expect(verifyGuestToken(token, later)).toEqual({ valid: false, reason: "expired" });
  });
});

describe("authenticateGuest middleware", () => {
  useTestDatabase();

  function buildTestApp() {
    const testApp = express();
    testApp.get("/guest/:token", authenticateGuest, (req, res) => {
      res.json({ success: true, data: req.guestAuth });
    });
    testApp.use(errorHandler);
    return testApp;
  }

  it("scopes access to a single guest invitation and invalidates on nonce rotation", async () => {
    const t = await setupTenant("ORGANIZATION_OWNER");
    const event = await createEvent(t);
    const guestA = await createGuest(t, event.id, { name: "Guest A", mobile: "+919800000001" });
    const guestB = await createGuest(t, event.id, { name: "Guest B", mobile: "+919800000002" });

    const invA = await EventGuest.findOne({ _id: guestA.id, organizationId: t.org.id });
    expect(invA).toBeTruthy();
    const { token: tokenA } = await issueGuestAccessToken(invA!);

    const testApp = buildTestApp();
    const okRes = await request(testApp).get(`/guest/${tokenA}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.eventGuestId).toBe(guestA.id);
    expect(okRes.body.data.eventGuestId).not.toBe(guestB.id);

    // Rotating the nonce immediately revokes the previous token
    const { token: rotatedTokenA } = await issueGuestAccessToken(invA!, { rotate: true });
    const oldRes = await request(testApp).get(`/guest/${tokenA}`);
    expect(oldRes.status).toBe(401);

    const newRes = await request(testApp).get(`/guest/${rotatedTokenA}`);
    expect(newRes.status).toBe(200);
  });
});
