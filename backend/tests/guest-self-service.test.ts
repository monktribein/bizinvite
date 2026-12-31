import request from "supertest";
import { describe, expect, it } from "vitest";
import { issueGuestAccessToken } from "../src/modules/guests/guest-token";
import { EventSession } from "../src/modules/sessions/model";
import { EventGuest } from "../src/modules/guests/model";
import { FunctionRsvp, GuestRequirement } from "../src/modules/rsvps/model";
import { app, createEvent, createGuest, setupTenant, useTestDatabase } from "./helpers";

useTestDatabase();

describe("guest self-service & function-wise RSVP", () => {
  it("isolates Guest A from Guest B, stores per-function RSVPs independently, and keeps logistics requested until confirmed", async () => {
    const t = await setupTenant();
    const event = await createEvent(t, { name: "Sharma Wedding" });
    const haldi = (
      await t.api.post("/api/v1/sessions", {
        eventId: event.id,
        name: "Haldi",
        startTime: "2027-01-10T10:00:00.000Z",
        endTime: "2027-01-10T13:00:00.000Z",
      })
    ).body.data;
    const reception = (
      await t.api.post("/api/v1/sessions", {
        eventId: event.id,
        name: "Reception",
        startTime: "2027-01-12T19:00:00.000Z",
        endTime: "2027-01-12T23:00:00.000Z",
      })
    ).body.data;

    const guestA = await createGuest(t, event.id, { name: "Guest A", mobile: "+919860000001", allowedCompanions: 3 });
    const guestB = await createGuest(t, event.id, { name: "Guest B", mobile: "+919860000002" });

    const invA = await EventGuest.findOne({ _id: guestA.id, organizationId: t.org.id });
    const { token: tokenA } = await issueGuestAccessToken(invA!);

    // Guest A loads portal
    const getRes = await request(app).get(`/api/v1/guest/${tokenA}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.guest.id).toBe(guestA.id);
    expect(getRes.body.data.functions).toHaveLength(2);

    // Tampered token cannot read Guest B
    const tamperedRes = await request(app).get(`/api/v1/guest/${tokenA.slice(0, -1)}X`);
    expect(tamperedRes.status).toBe(401);

    // Guest A attends Haldi ONLY, declines Reception, requests accommodation & transport
    const postRes = await request(app)
      .post(`/api/v1/guest/${tokenA}/rsvp`)
      .send({
        functions: [
          { sessionId: haldi.id, status: "attending", adultsCount: 2, childrenCount: 1 },
          { sessionId: reception.id, status: "declined", adultsCount: 0, childrenCount: 0 },
        ],
        adultsCount: 2,
        childrenCount: 1,
        needsAccommodation: true,
        needsTransport: true,
        pickupLocation: "Udaipur Railway Station",
      });
    expect(postRes.status).toBe(200);

    // Verify per-function isolation in DB & Guest B untouched
    const haldiRsvp = await FunctionRsvp.findOne({ organizationId: t.org.id, eventGuestId: guestA.id, sessionId: haldi.id });
    const recRsvp = await FunctionRsvp.findOne({ organizationId: t.org.id, eventGuestId: guestA.id, sessionId: reception.id });
    expect(haldiRsvp!.status).toBe("attending");
    expect(haldiRsvp!.adultsCount).toBe(2);
    expect(haldiRsvp!.childrenCount).toBe(1);
    expect(recRsvp!.status).toBe("declined");
    expect(await FunctionRsvp.countDocuments({ organizationId: t.org.id, eventGuestId: guestB.id })).toBe(0);

    // Logistics must be "requested", NEVER "confirmed" by guest
    const reqDoc = await GuestRequirement.findOne({ organizationId: t.org.id, eventGuestId: guestA.id });
    expect(reqDoc!.accommodationStatus).toBe("requested");
    expect(reqDoc!.transportStatus).toBe("requested");

    // Organizer function-wise summary & logistics list
    const fnSummary = await t.api.get(`/api/v1/rsvps/functions?eventId=${event.id}`);
    expect(fnSummary.status).toBe(200);
    const haldiSummary = fnSummary.body.data.find((f: { sessionId: string }) => f.sessionId === haldi.id);
    const recSummary = fnSummary.body.data.find((f: { sessionId: string }) => f.sessionId === reception.id);
    expect(haldiSummary).toMatchObject({ attendingCount: 1, declinedCount: 0, adultsCount: 2, childrenCount: 1 });
    expect(recSummary).toMatchObject({ attendingCount: 0, declinedCount: 1 });

    // Organizer confirms accommodation & transport
    const confirm = await t.api.patch(`/api/v1/rsvps/${guestA.id}/logistics`, {
      accommodationStatus: "confirmed",
      assignedHotel: "Taj Aravali",
      assignedRoom: "204",
      transportStatus: "assigned",
      assignedVehicle: "Innova RJ-27",
      notifyGuest: true,
    });
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.accommodationStatus).toBe("confirmed");
    expect(confirm.body.data.transportStatus).toBe("assigned");
  });

  it("accepts guest RSVPs after rsvpDeadline until the function starts", async () => {
    const t = await setupTenant();
    const past = new Date(Date.now() - 86400_000).toISOString();
    const event = await createEvent(t, { rsvpDeadline: past });
    const fn = (
      await t.api.post("/api/v1/sessions", {
        eventId: event.id,
        name: "Sangeet",
        startTime: new Date(Date.now() + 86400_000).toISOString(),
        endTime: new Date(Date.now() + 90000_000).toISOString(),
      })
    ).body.data;

    const guest = await createGuest(t, event.id, { name: "Late Guest", mobile: "+919860000003" });
    const inv = await EventGuest.findOne({ _id: guest.id, organizationId: t.org.id });
    const { token } = await issueGuestAccessToken(inv!);

    const answer = () =>
      request(app)
        .post(`/api/v1/guest/${token}/rsvp`)
        .send({ functions: [{ sessionId: fn.id, status: "attending", adultsCount: 1, childrenCount: 0 }] });
    expect((await answer()).status).toBe(200);
    await EventSession.updateOne({ _id: fn.id, organizationId: t.org.id }, { $set: { startTime: new Date(Date.now() - 3600_000) } });
    expect((await answer()).status).toBe(422);
  });
});
