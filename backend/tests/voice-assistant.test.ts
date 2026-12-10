import { describe, expect, it } from "vitest";
import { Message } from "../src/modules/conversations/model";
import { EventGuest, Guest } from "../src/modules/guests/model";
import { handleGuestAssistantMessage } from "../src/modules/voice-calls/assistant.service";
import { SupportTicket, VoiceCall } from "../src/modules/voice-calls/model";
import { runDueJobs } from "../src/scheduler/job-runner";
import { createEvent, createGuest, setupTenant, useTestDatabase } from "./helpers";

useTestDatabase();

describe("voice call agent & WhatsApp guest assistant", () => {
  it("queues only pending consented guests, updates RSVP on clear answer, and escalates unclear answers", async () => {
    const t = await setupTenant();
    const event = await createEvent(t, { name: "Yugam & Navya Wedding", timezone: "Asia/Kolkata" });

    const pendingClear = await createGuest(t, event.id, { name: "Rajeev", mobile: "+919880000001", allowedCompanions: 4 });
    const pendingUnclear = await createGuest(t, event.id, { name: "Suresh", mobile: "+919880000002" });
    const optedOut = await createGuest(t, event.id, { name: "Opted Out", mobile: "+919880000003" });
    await t.api.post(`/api/v1/guests/${optedOut.id}/opt-out`, {});

    // Queue clear attending call for Rajeev
    const q1 = await t.api.post("/api/v1/voice-calls/queue", {
      eventId: event.id,
      language: "hi",
      eventGuestIds: [pendingClear.id, optedOut.id],
      mockOutcome: "attending",
      mockHeadcount: 4,
    });
    expect(q1.status).toBe(202);
    expect(q1.body.data.queuedCount).toBe(1); // optedOut skipped

    // Queue unclear call for Suresh
    const q2 = await t.api.post("/api/v1/voice-calls/queue", {
      eventId: event.id,
      language: "en",
      eventGuestIds: [pendingUnclear.id],
      mockOutcome: "unclear",
    });
    expect(q2.status).toBe(202);

    // Run during quiet hours (23:00 IST = 17:30 UTC): jobs must defer, not call
    await runDueJobs(new Date("2027-01-05T17:30:00Z"));
    expect(await VoiceCall.countDocuments({ organizationId: t.org.id, status: "completed" })).toBe(0);

    // Run during daytime (11:00 IST = 05:30 UTC)
    await runDueJobs(new Date("2027-01-06T05:30:00Z"));

    const rajeevInv = await EventGuest.findOne({ _id: pendingClear.id, organizationId: t.org.id });
    expect(rajeevInv!.rsvpStatus).toBe("attending");
    expect(rajeevInv!.confirmedCompanions).toBe(3); // 4 total -> 3 companions

    const sureshInv = await EventGuest.findOne({ _id: pendingUnclear.id, organizationId: t.org.id });
    expect(sureshInv!.rsvpStatus).toBe("no_response"); // never assumed confirmed

    const tickets = await SupportTicket.find({ organizationId: t.org.id, source: "voice_escalation" });
    expect(tickets).toHaveLength(1);
    expect(tickets[0].guestName).toBe("Suresh");
  });

  it("answers location from approved event data and escalates unknown questions on WhatsApp", async () => {
    const t = await setupTenant();
    const event = await createEvent(t, { name: "Spiritual Katha", status: "active" });
    const g = await createGuest(t, event.id, { name: "Meera", mobile: "+919880000004" });
    const contact = await Guest.findOne({ _id: g.contactId, organizationId: t.org.id });

    const loc = await handleGuestAssistantMessage({
      organizationId: t.org.id,
      contact: contact!,
      eventId: event.id,
      text: "Where is the venue location?",
    });
    expect(loc.handled).toBe(true);
    expect(loc.escalated).toBe(false);
    expect(loc.reply).toContain("Taj Aravali Resort & Spa");

    const unknown = await handleGuestAssistantMessage({
      organizationId: t.org.id,
      contact: contact!,
      eventId: event.id,
      text: "Can I bring my pet dog?",
    });
    expect(unknown.handled).toBe(true);
    expect(unknown.escalated).toBe(true);
    expect(await SupportTicket.countDocuments({ organizationId: t.org.id, source: "whatsapp_assistant" })).toBe(1);
    expect(await Message.countDocuments({ organizationId: t.org.id, guestId: contact!._id })).toBe(2);
  });
});
