import { sendSessionToGuest } from "../conversations/messaging.service";
import { Event } from "../events/model";
import { EventGuest, GuestDoc } from "../guests/model";
import { communicationBlockReason } from "../guests/service";
import { GuestRequirement } from "../rsvps/model";
import { EventSession } from "../sessions/model";
import { SupportTicket } from "./model";

/**
 * WhatsApp Guest Assistant (Step 3):
 * Answers guest questions strictly from approved Event, EventSession, and
 * GuestRequirement records. Unknown questions create a SupportTicket for human follow-up.
 */
export async function handleGuestAssistantMessage(input: {
  organizationId: string;
  contact: GuestDoc;
  eventId?: string;
  text: string;
}): Promise<{ handled: boolean; escalated: boolean; reply?: string }> {
  const trimmed = input.text.trim();
  if (!trimmed || communicationBlockReason(input.contact)) {
    return { handled: false, escalated: false };
  }

  const invQuery: Record<string, unknown> = {
    organizationId: input.organizationId,
    guestId: input.contact._id,
    rsvpStatus: { $ne: "cancelled" },
  };
  if (input.eventId) invQuery.eventId = input.eventId;

  const invitation = await EventGuest.findOne(invQuery).sort({ createdAt: -1 });
  if (!invitation) return { handled: false, escalated: false };

  const event = await Event.findOne({ _id: invitation.eventId, organizationId: input.organizationId });
  if (!event || event.status === "cancelled") return { handled: false, escalated: false };

  const lower = trimmed.toLowerCase();
  let reply: string | null = null;
  let escalated = false;

  if (/\b(location|venue|address|map|where|direction)\b/.test(lower)) {
    const venue = [event.venue?.name, event.venue?.address, event.venue?.city].filter(Boolean).join(", ");
    const mapUrl = event.venue?.googleMapsUrl ? `\nMap: ${event.venue.googleMapsUrl}` : "";
    reply = venue
      ? `Venue for ${event.name}: ${venue}${mapUrl}`
      : `Venue details for ${event.name} will be shared shortly by our team.`;
  } else if (/\b(schedule|time|timing|function|haldi|mehendi|sangeet|reception|when)\b/.test(lower)) {
    const sessions = await EventSession.find({
      organizationId: input.organizationId,
      eventId: event._id,
      status: "scheduled",
      ...(invitation.invitedSessionIds?.length ? { _id: { $in: invitation.invitedSessionIds } } : {}),
    }).sort({ startTime: 1 });
    if (sessions.length > 0) {
      const tz = event.timezone || "Asia/Kolkata";
      const lines = sessions.map(
        (s) => `• ${s.name}: ${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(s.startTime)}`
      );
      reply = `Schedule for ${event.name}:\n${lines.join("\n")}`;
    }
  } else if (/\b(hotel|room|stay|accommodation|transport|pickup|car|cab)\b/.test(lower)) {
    const reqDoc = await GuestRequirement.findOne({ organizationId: input.organizationId, eventGuestId: invitation._id });
    const parts: string[] = [];
    if (reqDoc?.accommodationStatus && reqDoc.accommodationStatus !== "none") {
      parts.push(
        `Accommodation: ${reqDoc.accommodationStatus}${reqDoc.assignedHotel ? ` (${reqDoc.assignedHotel}${reqDoc.assignedRoom ? `, Room ${reqDoc.assignedRoom}` : ""})` : ""}`
      );
    }
    if (reqDoc?.transportStatus && reqDoc.transportStatus !== "none") {
      parts.push(
        `Transport: ${reqDoc.transportStatus}${reqDoc.assignedVehicle ? ` (${reqDoc.assignedVehicle})` : ""}`
      );
    }
    reply = parts.length > 0 ? parts.join("\n") : "No accommodation or transport arrangement is assigned yet. Our team can help you update your request.";
  } else if (/\b(contact|help|support|phone|call)\b/.test(lower) && event.contactPersons?.length) {
    const contacts = event.contactPersons.map((c) => `• ${c.name}${c.role ? ` (${c.role})` : ""}: ${c.phone ?? ""}`).join("\n");
    reply = `Event support contacts for ${event.name}:\n${contacts}`;
  } else if (event.faqs?.length) {
    const matchedFaq = event.faqs.find((f) => f.question && lower.includes(f.question.toLowerCase().slice(0, 12)));
    if (matchedFaq?.answer) reply = matchedFaq.answer;
  }

  if (!reply) {
    escalated = true;
    await SupportTicket.create({
      organizationId: input.organizationId,
      eventId: event._id,
      eventGuestId: invitation._id,
      guestId: input.contact._id,
      guestName: invitation.name,
      mobile: input.contact.mobile,
      source: "whatsapp_assistant",
      status: "open",
      subject: `WhatsApp query from ${invitation.name}`,
      question: trimmed,
    });
    reply = `Thank you, ${invitation.name}. We have forwarded your message to the ${event.name} support team, who will assist you shortly.`;
  }

  await sendSessionToGuest({
    organizationId: input.organizationId,
    mobile: input.contact.mobile,
    guestName: input.contact.name,
    guestId: input.contact._id,
    eventGuestId: invitation._id,
    eventId: event._id,
    purpose: "reply",
    text: reply,
  });

  return { handled: true, escalated, reply };
}
