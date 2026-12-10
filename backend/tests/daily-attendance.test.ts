import request from "supertest";
import { describe, expect, it } from "vitest";
import { Message } from "../src/modules/conversations/model";
import { issueGuestAccessToken } from "../src/modules/guests/guest-token";
import { EventGuest } from "../src/modules/guests/model";
import { planMorningAttendanceChecks } from "../src/modules/rsvps/daily-attendance.service";
import { FunctionRsvp } from "../src/modules/rsvps/model";
import { runDueJobs } from "../src/scheduler/job-runner";
import { app, createEvent, createGuest, jobsOfType, setupTenant, useTestDatabase } from "./helpers";

useTestDatabase();

describe("morning-of-function daily attendance checks", () => {
  it("plans in the function timezone, avoids duplicates, keeps non-replies pending, and updates on reply", async () => {
    const t = await setupTenant();

    // Event 1 in Asia/Kolkata (UTC+05:30)
    const istEvent = await createEvent(t, {
      name: "Delhi Wedding",
      status: "active",
      timezone: "Asia/Kolkata",
      startDate: "2027-01-10T00:00:00.000Z",
      endDate: "2027-01-12T23:59:59.000Z",
    });
    const istHaldi = (
      await t.api.post("/api/v1/sessions", {
        eventId: istEvent.id,
        name: "Haldi",
        startTime: "2027-01-10T05:30:00.000Z", // 11:00 IST on Jan 10
        endTime: "2027-01-10T10:30:00.000Z",
        timezone: "Asia/Kolkata",
      })
    ).body.data;

    // Event 2 in America/New_York (UTC-05:00)
    const nyEvent = await createEvent(t, {
      name: "NY Gala",
      status: "active",
      timezone: "America/New_York",
      startDate: "2027-01-10T00:00:00.000Z",
      endDate: "2027-01-12T23:59:59.000Z",
    });
    await t.api.post("/api/v1/sessions", {
      eventId: nyEvent.id,
      name: "Brunch",
      startTime: "2027-01-10T16:00:00.000Z", // 11:00 EST on Jan 10
      endTime: "2027-01-10T20:00:00.000Z",
      timezone: "America/New_York",
    });

    const g1 = await createGuest(t, istEvent.id, { name: "Rajeev", mobile: "+919870000001" });
    await createGuest(t, nyEvent.id, { name: "Alex", mobile: "+919870000002" });

    // 02:00 UTC = 07:30 IST (before 08:00) and 21:00 Jan 9 EST -> nothing planned
    const early = await planMorningAttendanceChecks(new Date("2027-01-10T02:00:00Z"));
    expect(early.planned).toBe(0);

    // 03:00 UTC = 08:30 IST (after 08:00) and 22:00 Jan 9 EST -> only IST function planned
    const istMorning = await planMorningAttendanceChecks(new Date("2027-01-10T03:00:00Z"));
    expect(istMorning.planned).toBe(1);

    // Repeated tick must NOT create duplicate jobs
    const repeat = await planMorningAttendanceChecks(new Date("2027-01-10T03:30:00Z"));
    expect(repeat.planned).toBe(0);
    expect(await jobsOfType("daily.attendance-send")).toHaveLength(1);

    await runDueJobs(new Date("2027-01-10T03:30:00Z"));
    const msgs = await Message.find({ organizationId: t.org.id, purpose: "reply" });
    expect(msgs).toHaveLength(1);
    expect(msgs[0].body).toContain("attending Haldi today");

    // No reply -> dailyAttendanceStatus must remain "pending"
    const fnRsvp = await FunctionRsvp.findOne({ organizationId: t.org.id, eventGuestId: g1.id, sessionId: istHaldi.id });
    expect(fnRsvp!.dailyAttendanceStatus).toBe("pending");

    // Guest confirms same-day attendance via secure link
    const inv = await EventGuest.findOne({ _id: g1.id, organizationId: t.org.id });
    const { token } = await issueGuestAccessToken(inv!);
    const replyRes = await request(app)
      .post(`/api/v1/guest/${token}/daily-attendance`)
      .send({ sessionId: istHaldi.id, status: "attending" });
    expect(replyRes.status).toBe(200);
    expect(replyRes.body.data.dailyAttendanceStatus).toBe("attending");

    const summary = await t.api.get(`/api/v1/rsvps/functions?eventId=${istEvent.id}`);
    expect(summary.body.data[0].confirmedTodayCount).toBe(1);
  });

  it("sends nothing when the event is cancelled", async () => {
    const t = await setupTenant();
    const event = await createEvent(t, {
      name: "Cancelled Event",
      status: "cancelled",
      timezone: "Asia/Kolkata",
    });
    await t.api.post("/api/v1/sessions", {
      eventId: event.id,
      name: "Sangeet",
      startTime: "2027-01-10T12:00:00.000Z",
      endTime: "2027-01-10T16:00:00.000Z",
    });
    await createGuest(t, event.id, { name: "Guest X", mobile: "+919870000003" });

    const res = await planMorningAttendanceChecks(new Date("2027-01-10T04:00:00Z"));
    expect(res.planned).toBe(0);
  });
});
