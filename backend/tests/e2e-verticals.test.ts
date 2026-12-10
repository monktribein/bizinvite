import request from "supertest";
import { describe, expect, it } from "vitest";
import { issueGuestAccessToken } from "../src/modules/guests/guest-token";
import { EventGuest } from "../src/modules/guests/model";
import { runDueJobs } from "../src/scheduler/job-runner";
import { app, createEvent, setupTenant, useTestDatabase } from "./helpers";

useTestDatabase();

async function importSyntheticGuests(
  t: Awaited<ReturnType<typeof setupTenant>>,
  eventId: string,
  count: number,
  prefix: string,
  phonePrefix: string
) {
  const rows = Array.from({ length: count }, (_, i) => `${prefix} ${i},${phonePrefix}${String(i).padStart(7, "0")}`);
  const preview = await t.api
    .upload("/api/v1/imports/guests/preview")
    .attach("file", Buffer.from(["Name,Mobile", ...rows].join("\n")), { filename: "guests.csv", contentType: "text/csv" });
  expect(preview.status).toBe(200);

  const commit = await t.api.post("/api/v1/imports/guests", {
    importId: preview.body.data.importId,
    eventId,
  });
  expect([200, 202]).toContain(commit.status);
  if (commit.status === 202) await runDueJobs();
  expect(await EventGuest.countDocuments({ organizationId: t.org.id, eventId })).toBe(count);
}

describe("E2E multi-vertical scenarios (Wedding 500, Corporate 200, Spiritual 1,000)", () => {
  it("runs Wedding (500), Corporate (200), and Spiritual (1,000) on one shared platform", async () => {
    const t = await setupTenant();

    // 1. Wedding (500 synthetic guests)
    const wedding = await createEvent(t, { name: "Wedding Reception", category: "wedding", status: "active" });
    const haldi = (
      await t.api.post("/api/v1/sessions", {
        eventId: wedding.id,
        name: "Haldi",
        startTime: "2027-02-10T05:30:00.000Z",
        endTime: "2027-02-10T09:30:00.000Z",
      })
    ).body.data;
    await importSyntheticGuests(t, wedding.id, 500, "Wedding Guest", "981");

    const oneWeddingGuest = await EventGuest.findOne({ organizationId: t.org.id, eventId: wedding.id });
    const { token: wToken } = await issueGuestAccessToken(oneWeddingGuest!);
    const wRsvp = await request(app)
      .post(`/api/v1/guest/${wToken}/rsvp`)
      .send({
        functions: [{ sessionId: haldi.id, status: "attending", adultsCount: 2, childrenCount: 0 }],
        needsAccommodation: true,
      });
    expect(wRsvp.status).toBe(200);

    // 2. Corporate (200 synthetic guests)
    const corporate = await createEvent(t, { name: "Annual Summit", category: "corporate", status: "active" });
    await importSyntheticGuests(t, corporate.id, 200, "Corp Delegate", "982");

    // 3. Spiritual (1,000 synthetic guests)
    const spiritual = await createEvent(t, { name: "Bhagwat Katha", category: "spiritual", status: "active" });
    await importSyntheticGuests(t, spiritual.id, 1000, "Devotee", "983");

    const summary = await t.api.get(`/api/v1/rsvps/summary?eventId=${wedding.id}`);
    expect(summary.status).toBe(200);
    expect(summary.body.data.totalInvited).toBe(500);
    expect(summary.body.data.attending).toBe(1);
  }, 60_000);
});
