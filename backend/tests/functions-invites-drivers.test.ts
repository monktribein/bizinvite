import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { CreditWallet } from "../src/modules/billing/credit.model";
import { Campaign, CampaignRecipient } from "../src/modules/campaigns/model";
import { Conversation, Message } from "../src/modules/conversations/model";
import * as whatsappClient from "../src/modules/conversations/whatsapp.client";
import { handleGuestAssistantMessage } from "../src/modules/voice-calls/assistant.service";
import { issueGuestAccessToken } from "../src/modules/guests/guest-token";
import { EventGuest, Guest } from "../src/modules/guests/model";
import { FunctionRsvp, GuestRequirement } from "../src/modules/rsvps/model";
import { runDueJobs } from "../src/scheduler/job-runner";
import { app, createApprovedTemplate, createEvent, createGuest, setupTenant, Tenant, useTestDatabase } from "./helpers";

useTestDatabase();

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function tenantWithCredits() {
  const t = await setupTenant();
  await CreditWallet.create({ organizationId: t.org.id, includedCredits: 1000 });
  return t;
}

async function wedding(t: Tenant) {
  const start = Date.now() + 30 * 86400000;
  const at = (hours: number) => new Date(start + hours * 3600000).toISOString();
  return createEvent(t, {
    contactPersons: [{ name: "Help Desk", role: "Customer Care", phone: "+919800000001" }],
    sessions: ["Haldi", "Sangeet", "Cocktail Party"].map((name, i) => ({
      name,
      startTime: at(i * 5),
      endTime: at(i * 5 + 3),
      ...(name === "Sangeet" ? { venueName: "Lake Lawn", venueAddress: "2 Ghat Road, Udaipur" } : {}),
    })),
  });
}

async function portalToken(guestId: string, organizationId: string) {
  const invitation = await EventGuest.findOne({ _id: guestId, organizationId });
  return (await issueGuestAccessToken(invitation!)).token;
}

describe("functions per guest", () => {
  it("sends one card per invited function and none for the others", async () => {
    const t = await tenantWithCredits();
    const event = await wedding(t);
    const [haldi, sangeet, cocktail] = event.sessions;
    const guest = await createGuest(t, event.id, { invitedSessionIds: [haldi.id, cocktail.id] });
    const template = await createApprovedTemplate(t.org.id);
    const upload = vi.spyOn(whatsappClient, "uploadMedia");

    await t.api.post(`/api/v1/sessions/${haldi.id}/card`).expect(422);
    await request(app)
      .post(`/api/v1/sessions/${haldi.id}/card`)
      .set("Authorization", `Bearer ${t.token}`)
      .attach("file", PNG, { filename: "haldi.png", contentType: "image/png" })
      .expect(200);

    const res = await t.api.post("/api/v1/campaigns", { eventId: event.id, name: "Cards", templateId: template.id, perFunctionCards: true });
    expect(res.status).toBe(201);
    await runDueJobs();

    const messages = await Message.find({ organizationId: t.org.id, campaignId: res.body.data.id }).sort({ createdAt: 1 });
    expect(messages.map((m) => String(m.sessionId))).toEqual([haldi.id, cocktail.id]);
    expect(messages.map((m) => String(m.sessionId))).not.toContain(sangeet.id);
    // Haldi carries the uploaded artwork; the Cocktail Party card is generated.
    expect(upload.mock.calls.map((c) => c[0].filename)).toEqual(["haldi.png", `invite-${cocktail.id}.png`]);
    const recipient = await CampaignRecipient.findOne({ organizationId: t.org.id, campaignId: res.body.data.id });
    expect(recipient?.status).toBe("sent");
    expect((await Campaign.findOne({ _id: res.body.data.id, organizationId: t.org.id }))?.status).toBe("completed");
    upload.mockRestore();

    const token = await portalToken(guest.id, t.org.id);
    await request(app).get(`/api/v1/guest/${token}/functions/${haldi.id}/card`).expect(200).expect("Content-Type", "image/png");
    await request(app).get(`/api/v1/guest/${token}/functions/${sangeet.id}/card`).expect(404);
  });

  it("refuses to delete a function guests are invited to, and cancels replies for dropped functions", async () => {
    const t = await tenantWithCredits();
    const event = await wedding(t);
    const [haldi, sangeet] = event.sessions;
    const guest = await createGuest(t, event.id);
    const token = await portalToken(guest.id, t.org.id);
    await request(app)
      .post(`/api/v1/guest/${token}/rsvp`)
      .send({ functions: event.sessions.map((s) => ({ sessionId: s.id, status: "attending", adultsCount: 1, childrenCount: 0 })) })
      .expect(200);

    // Changing from "all functions" to Haldi only must cancel the other two replies.
    await t.api.patch(`/api/v1/guests/${guest.id}`, { invitedSessionIds: [haldi.id] }).expect(200);
    const rows = await FunctionRsvp.find({ organizationId: t.org.id, eventGuestId: guest.id });
    expect(rows.find((r) => String(r.sessionId) === sangeet.id)?.status).toBe("cancelled");
    expect(rows.find((r) => String(r.sessionId) === haldi.id)?.status).toBe("attending");

    await t.api.delete(`/api/v1/sessions/${haldi.id}`).expect(409);
  });
});

describe("driver details", () => {
  let t: Tenant;
  let eventId: string;
  let guest: { id: string; mobile: string };
  let driverId: string;

  beforeEach(async () => {
    t = await tenantWithCredits();
    eventId = (await wedding(t)).id;
    guest = await createGuest(t, eventId);
    const driver = await t.api.post("/api/v1/logistics/drivers", {
      eventId,
      name: "Ramesh Kumar",
      phone: "+919811111111",
      vehicleNumber: "RJ27 AB 1234",
      vehicleBrand: "Toyota",
      vehicleModel: "Innova",
      seatCapacity: 6,
    });
    driverId = driver.body.data.id;
    await request(app)
      .post(`/api/v1/logistics/drivers/${driverId}/photo`)
      .set("Authorization", `Bearer ${t.token}`)
      .attach("file", PNG, { filename: "car.png", contentType: "image/png" })
      .expect(200);
  });

  const assign = () =>
    t.api.post("/api/v1/logistics/trips", {
      eventId,
      legType: "arrival_pickup",
      driverId,
      eventGuestIds: [guest.id],
      pickupLocation: "Udaipur Airport",
      dropLocation: "Taj Aravali",
      landingOrScheduledAt: new Date(Date.now() + 29 * 86400000).toISOString(),
    });

  it("reports that nothing was sent when WhatsApp would reject a free-form message", async () => {
    const res = await assign();
    expect(res.status).toBe(201);
    expect(res.body.data.notifications[0]).toMatchObject({ status: "not_sent" });
    expect(await Message.countDocuments({ organizationId: t.org.id })).toBe(0);
  });

  it("sends the car and driver with the photo inside the 24-hour window", async () => {
    const contact = await Guest.findOne({ organizationId: t.org.id });
    await Conversation.create({ organizationId: t.org.id, mobile: contact!.mobile, lastInboundAt: new Date() });
    const res = await assign();
    expect(res.body.data.notifications[0]).toMatchObject({ status: "sent" });
    const message = await Message.findOne({ organizationId: t.org.id });
    expect(message?.type).toBe("image");
    for (const part of ["Ramesh Kumar", "+919811111111", "Toyota Innova", "RJ27 AB 1234", "Help Desk"]) expect(message?.body).toContain(part);
  });

  it("uses the event's driver template, and shows the car on the guest page without other passengers", async () => {
    const template = await createApprovedTemplate(t.org.id, {
      bodyText: "Driver {{1}} {{2}}, {{3}} {{4}}",
      variables: ["driver_name", "driver_phone", "vehicle_details", "vehicle_number"],
      buttons: [],
    });
    await t.api.patch(`/api/v1/events/${eventId}`, { communication: { driverTemplateId: template.id } }).expect(200);
    const res = await assign();
    expect(res.body.data.notifications[0]).toMatchObject({ status: "sent" });
    expect((await Message.findOne({ organizationId: t.org.id }))?.body).toBe("Driver Ramesh Kumar +919811111111, Toyota Innova RJ27 AB 1234");

    const token = await portalToken(guest.id, t.org.id);
    const portal = await request(app).get(`/api/v1/guest/${token}`).expect(200);
    const trip = portal.body.data.logistics.trips[0];
    expect(trip).toMatchObject({ vehicleBrand: "Toyota", vehicleModel: "Innova", hasVehiclePhoto: true });
    expect(trip.eventGuestIds).toBeUndefined();
    expect(trip.notifications).toBeUndefined();
    await request(app).get(`/api/v1/guest/${token}/trips/${trip._id}/vehicle-photo`).expect(200).expect("Content-Type", "image/png");

    const sessions = portal.body.data.functions;
    expect(sessions[1].googleMapsUrl).toContain("Ghat%20Road");

    const send = vi.spyOn(whatsappClient, "sendSessionMessage");
    const contact = await Guest.findOne({ organizationId: t.org.id });
    const driverReply = await handleGuestAssistantMessage({ organizationId: t.org.id, contact: contact!, text: "who is my driver?" });
    expect(driverReply.reply).toContain("RJ27 AB 1234");
    const care = await handleGuestAssistantMessage({ organizationId: t.org.id, contact: contact!, text: "customer care number" });
    expect(care.reply).toContain("+919800000001");
    send.mockRestore();
  });

  it("rejects guests from another event", async () => {
    const other = await createGuest(t, (await wedding(t)).id);
    guest = other;
    expect((await assign()).status).toBe(422);
  });
});

describe("room details", () => {
  let t: Tenant;
  let eventId: string;
  let guest: { id: string };
  let roomId: string;

  beforeEach(async () => {
    t = await tenantWithCredits();
    eventId = (await wedding(t)).id;
    guest = await createGuest(t, eventId);
    const arranged = await t.api
      .post("/api/v1/logistics/rooms/auto-arrange", { eventId, hotelName: "Grand Palace Hotel", eventGuestIds: [guest.id], totalPax: 2 })
      .expect(201);
    roomId = arranged.body.data.rooms[0].id;
  });

  const save = (body: Record<string, unknown>) =>
    request(app).patch(`/api/v1/logistics/rooms/${roomId}`).set("Authorization", `Bearer ${t.token}`).send(body);
  const send = () => t.api.post(`/api/v1/logistics/rooms/${roomId}/notify`, {});

  const useTemplate = async () => {
    const template = await createApprovedTemplate(t.org.id, {
      bodyText: "Hello {{1}}, {{2}} room {{3}} {{4}} from {{5}}",
      variables: ["guest_name", "hotel_name", "room_number", "room_type", "check_in"],
      buttons: [],
    });
    await t.api.patch(`/api/v1/events/${eventId}`, { communication: { roomTemplateId: template.id } }).expect(200);
  };

  it("does not send the number that auto-arrange made up", async () => {
    await useTemplate();
    expect((await send()).status).toBe(422);
    expect(await Message.countDocuments({ organizationId: t.org.id })).toBe(0);
  });

  it("sends the room with the template once its details are filled in", async () => {
    await useTemplate();
    await save({ roomNumber: "402" }).expect(200);
    expect((await send()).status).toBe(422);
    await save({ roomType: "Deluxe Double", checkInAt: "2027-01-15T08:30:00.000Z" }).expect(200);
    const res = await send();
    expect(res.body.data[0]).toMatchObject({ status: "sent" });
    const body = (await Message.findOne({ organizationId: t.org.id }))!.body;
    for (const part of ["Grand Palace Hotel", "room 402", "Deluxe Double", "15 Jan 2027"]) expect(body).toContain(part);
    expect((await GuestRequirement.findOne({ organizationId: t.org.id, eventGuestId: guest.id }))?.assignedRoom).toBe("402");
  });

  it("without a template, reports who could not be reached", async () => {
    await save({ roomNumber: "402" }).expect(200);
    expect((await send()).body.data[0]).toMatchObject({ status: "not_sent" });
  });

  it("loads the logistics page data and the driver's page once guests are assigned", async () => {
    const overview = await t.api.get(`/api/v1/logistics/overview?eventId=${eventId}`).expect(200);
    expect(overview.body.data.rooms[0].assignedGuestIds[0].guestId.name).toBeTruthy();

    const driver = await t.api.post("/api/v1/logistics/drivers", { eventId, name: "Suresh Kumar", phone: "+919822222222", seatCapacity: 4 });
    await t.api
      .post("/api/v1/logistics/trips", {
        eventId,
        legType: "arrival_pickup",
        driverId: driver.body.data.id,
        eventGuestIds: [guest.id],
        pickupLocation: "Terminal 3",
        dropLocation: "Grand Palace Hotel",
        landingOrScheduledAt: new Date(Date.now() + 29 * 86400000).toISOString(),
      })
      .expect(201);
    const trips = await t.api.get(`/api/v1/logistics/overview?eventId=${eventId}`).expect(200);
    expect(trips.body.data.trips[0].eventGuestIds[0].guestId.name).toBeTruthy();
    const portal = await request(app).get(`/api/v1/driver/${driver.body.data.driverToken}`);
    expect(portal.status).toBe(200);
    expect(portal.body.data.trips[0].eventGuestIds[0].guestId.name).toBeTruthy();
  });

  it("removes the room from a guest who is moved out of it", async () => {
    const other = await createGuest(t, eventId);
    await t.api.post(`/api/v1/logistics/rooms/${roomId}/allocate`, { eventGuestIds: [other.id] }).expect(200);
    const old = await GuestRequirement.findOne({ organizationId: t.org.id, eventGuestId: guest.id });
    expect(old?.assignedRoom).toBeUndefined();
  });
});

describe("deleting a guest", () => {
  it("removes them from the list and their room, and lets them be added again afresh", async () => {
    const t = await tenantWithCredits();
    const eventId = (await wedding(t)).id;
    const guest = await createGuest(t, eventId);
    const arranged = await t.api
      .post("/api/v1/logistics/rooms/auto-arrange", { eventId, hotelName: "Grand Palace Hotel", eventGuestIds: [guest.id], totalPax: 2 })
      .expect(201);
    await request(app).delete(`/api/v1/guests/${guest.id}`).set("Authorization", `Bearer ${t.token}`).expect(200);

    expect((await t.api.get(`/api/v1/guests?eventId=${eventId}`).expect(200)).body.data).toHaveLength(0);
    const overview = await t.api.get(`/api/v1/logistics/overview?eventId=${eventId}`).expect(200);
    expect(overview.body.data.rooms.find((r: { _id: string }) => r._id === arranged.body.data.rooms[0].id).assignedGuestIds).toHaveLength(0);

    const again = await createGuest(t, eventId, { mobile: guest.mobile, name: "Back Again" });
    expect(again.id).toBe(guest.id);
    const list = await t.api.get(`/api/v1/guests?eventId=${eventId}`).expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({ name: "Back Again", rsvpStatus: "no_response" });
  });
});
