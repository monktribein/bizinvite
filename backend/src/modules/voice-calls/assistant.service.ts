import { sendSessionToGuest } from "../conversations/messaging.service";
import { Event } from "../events/model";
import { EventGuest, GuestDoc } from "../guests/model";
import { communicationBlockReason } from "../guests/service";
import { GuestRequirement } from "../rsvps/model";
import { EventSession } from "../sessions/model";
import { SupportTicket } from "./model";
import { TransportTrip } from "../logistics/model";
import { vehicleDescription } from "../logistics/notify";
import { functionPlace, mapLink } from "../../common/utils/maps";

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

  const invitedFunctions = () =>
    EventSession.find({
      organizationId: input.organizationId,
      eventId: event._id,
      status: "scheduled",
      ...(invitation.invitedSessionIds?.length ? { _id: { $in: invitation.invitedSessionIds } } : {}),
    }).sort({ startTime: 1 });
  const when = (date: Date) =>
    new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: event.timezone || "Asia/Kolkata" }).format(date);
  const contacts = (event.contactPersons ?? [])
    .filter((c) => c.phone)
    .map((c) => `• ${c.name}${c.role ? ` (${c.role})` : ""}: ${c.phone}`)
    .join("\n");

  if (/\b(location|venue|address|map|where|direction)\b/.test(lower)) {
    const sessions = await invitedFunctions();
    const places = sessions.map((s) => {
      const place = functionPlace(s, event.venue);
      const label = [place.name, place.address].filter(Boolean).join(", ");
      return `• ${s.name}: ${label}${place.mapUrl ? `\n  Map: ${place.mapUrl}` : ""}`;
    });
    const venue = [event.venue?.name, event.venue?.address, event.venue?.city].filter(Boolean).join(", ");
    if (places.length) reply = `Venues for ${event.name}:\n${places.join("\n")}`;
    else if (venue) reply = `Venue for ${event.name}: ${venue}\nMap: ${mapLink(event.venue ?? {})}`;
    else reply = `Venue details for ${event.name} will be shared shortly by our team.`;
  } else if (/\b(schedule|date|time|timing|function|haldi|mehendi|sangeet|cocktail|reception|when)\b/.test(lower)) {
    const sessions = await invitedFunctions();
    if (sessions.length > 0) {
      reply = `Schedule for ${event.name}:\n${sessions.map((s) => `• ${s.name}: ${when(s.startTime)}`).join("\n")}`;
    }
  } else if (/\b(hotel|room|stay|accommodation|transport|pickup|pick up|drop|driver|car|cab)\b/.test(lower)) {
    const [reqDoc, trips] = await Promise.all([
      GuestRequirement.findOne({ organizationId: input.organizationId, eventGuestId: invitation._id }),
      TransportTrip.find({
        organizationId: input.organizationId,
        eventGuestIds: invitation._id,
        status: { $in: ["scheduled", "picked_up"] },
      }).sort({ landingOrScheduledAt: 1 }),
    ]);
    const parts: string[] = [];
    if (reqDoc?.accommodationStatus && reqDoc.accommodationStatus !== "none") {
      parts.push(
        `Accommodation: ${reqDoc.accommodationStatus}${reqDoc.assignedHotel ? ` (${reqDoc.assignedHotel}${reqDoc.assignedRoom ? `, Room ${reqDoc.assignedRoom}` : ""})` : ""}`
      );
    }
    for (const trip of trips) {
      parts.push(
        `Pickup ${when(trip.landingOrScheduledAt)}: ${trip.pickupLocation} to ${trip.dropLocation}\n` +
          `Driver: ${trip.driverName}, ${trip.driverPhone}\n` +
          `Car: ${vehicleDescription(trip)}${trip.vehicleNumber ? `, ${trip.vehicleNumber}` : ""}`
      );
    }
    if (!trips.length && reqDoc?.transportStatus && reqDoc.transportStatus !== "none") {
      parts.push(`Transport: ${reqDoc.transportStatus}`);
    }
    reply = parts.length > 0 ? parts.join("\n") : "No accommodation or transport arrangement is assigned yet. Our team can help you update your request.";
    if (contacts) reply += `\nCustomer care:\n${contacts}`;
  } else if (/\b(contact|help|support|phone|call|care|number)\b/.test(lower) && contacts) {
    reply = `Customer care for ${event.name}:\n${contacts}`;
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
