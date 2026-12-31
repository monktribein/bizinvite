import { Errors } from "../../common/errors/app-error";
import { uploadStoredMediaToWhatsApp } from "../campaigns/media";
import { phoneNumberIdFor, sendSessionToGuest, sendTemplateToGuest } from "../conversations/messaging.service";
import { Conversation } from "../conversations/model";
import { Event, EventDoc } from "../events/model";
import { EventGuest, Guest, GuestDoc, EventGuestDoc } from "../guests/model";
import { communicationBlockReason } from "../guests/service";
import { buildVariableContext } from "../templates/context";
import type { VariableContext } from "../templates/variables";
import { Template, TemplateDoc } from "../templates/model";
import { templateSendProblem } from "../templates/service";
import { Driver, HotelRoom, TransportTrip } from "./model";

export interface GuestNotification {
  eventGuestId: string;
  guestName: string;
  status: "sent" | "not_sent";
  reason?: string;
  at: Date;
}

/** Free-form WhatsApp messages are only delivered this long after the guest last wrote. */
const SESSION_WINDOW_MS = 24 * 60 * 60 * 1000;

export function vehicleDescription(v: { vehicleBrand?: string | null; vehicleModel?: string | null; vehicleType: string }) {
  return [v.vehicleBrand, v.vehicleModel].filter(Boolean).join(" ") || v.vehicleType.replace(/_/g, " ");
}

function customerCare(event: EventDoc) {
  return (event.contactPersons ?? [])
    .filter((c) => c.phone)
    .map((c) => `${c.name}: ${c.phone}`)
    .join(", ");
}

function formatWhen(date: Date, event: EventDoc) {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: event.timezone || "Asia/Kolkata" }).format(date);
}

/**
 * Sends each guest a logistics message: the event's approved template when one is chosen,
 * otherwise a free-form message if WhatsApp allows one.
 */
async function sendToGuests(input: {
  organizationId: string;
  event: EventDoc;
  eventGuestIds: unknown[];
  template: TemplateDoc | null;
  noTemplateReason: string;
  context: VariableContext;
  text: (guestName: string) => string[];
  /** Photo sent as the image header, or with the free-form message. */
  photoMediaId?: string;
  photoProblem?: string;
}): Promise<GuestNotification[]> {
  const { organizationId, event, template, photoMediaId } = input;
  const invitations: EventGuestDoc[] = await EventGuest.find({ organizationId, eventId: event._id, _id: { $in: input.eventGuestIds } });

  const results: GuestNotification[] = [];
  for (const invitation of invitations) {
    const result: GuestNotification = { eventGuestId: invitation.id as string, guestName: invitation.name, status: "not_sent", at: new Date() };
    results.push(result);
    try {
      const contact: GuestDoc | null = await Guest.findOne({ _id: invitation.guestId, organizationId });
      const blocked = contact ? communicationBlockReason(contact) : "contact_missing";
      if (!contact || blocked) {
        result.reason = `Guest cannot be messaged (${blocked})`;
        continue;
      }
      const common = {
        organizationId,
        mobile: contact.mobile,
        guestName: contact.name,
        guestId: contact._id,
        eventGuestId: invitation._id,
        eventId: event._id,
      };
      if (template) {
        const problem =
          templateSendProblem(template) ?? (template.headerType === "IMAGE" && !photoMediaId ? input.photoProblem ?? "Template needs a photo" : null);
        if (problem) {
          result.reason = problem;
          continue;
        }
        await sendTemplateToGuest({
          ...common,
          template,
          headerMedia: template.headerType === "IMAGE" ? { type: "image", id: photoMediaId! } : undefined,
          context: { ...buildVariableContext({ event, invitation }), ...input.context },
          purpose: "schedule_update",
        });
      } else {
        const conversation = await Conversation.findOne({ organizationId, mobile: contact.mobile });
        if (!conversation?.lastInboundAt || Date.now() - conversation.lastInboundAt.getTime() > SESSION_WINDOW_MS) {
          result.reason = input.noTemplateReason;
          continue;
        }
        const care = customerCare(event);
        await sendSessionToGuest({
          ...common,
          imageMediaId: photoMediaId,
          text: [...input.text(contact.name), ...(care ? [`Customer care: ${care}`] : [])].join("\n"),
          purpose: "confirmation",
        });
      }
      result.status = "sent";
    } catch (err) {
      result.reason = (err as Error).message.slice(0, 300);
    }
  }
  return results;
}

async function findTemplate(organizationId: string, templateId: unknown): Promise<TemplateDoc | null> {
  return templateId ? Template.findOne({ _id: templateId, organizationId }) : null;
}

/**
 * Sends each assigned guest their driver's name, number, car and car photo. The outcome per
 * guest is stored on the trip so the host can see who has not received it.
 */
export async function notifyTripGuests(organizationId: string, tripId: string): Promise<GuestNotification[]> {
  const trip = await TransportTrip.findOne({ _id: tripId, organizationId });
  if (!trip) throw Errors.notFound("Trip");
  const [driver, event] = await Promise.all([
    Driver.findOne({ _id: trip.driverId, organizationId }),
    Event.findOne({ _id: trip.eventId, organizationId }),
  ]);
  if (!driver || !event) throw Errors.notFound("Trip");
  const template = await findTemplate(organizationId, event.communication?.driverTemplateId);

  let photoMediaId: string | undefined;
  let photoProblem: string | undefined;
  const usesPhoto = !template || template.headerType === "IMAGE";
  if (driver.photoFileId && usesPhoto) {
    try {
      const uploaded = await uploadStoredMediaToWhatsApp(organizationId, String(driver.photoFileId), await phoneNumberIdFor(organizationId));
      photoMediaId = uploaded.id;
    } catch (err) {
      photoProblem = `Car photo could not be uploaded: ${(err as Error).message}`;
    }
  }

  const when = formatWhen(trip.landingOrScheduledAt, event);
  const car = vehicleDescription(trip);
  const number = trip.vehicleNumber || "-";

  const results = await sendToGuests({
    organizationId,
    event,
    eventGuestIds: trip.eventGuestIds,
    template,
    noTemplateReason: "Guest has not messaged in the last 24 hours. Choose an approved driver template.",
    photoMediaId,
    photoProblem,
    context: {
      driver_name: trip.driverName,
      driver_phone: trip.driverPhone,
      vehicle_details: car,
      vehicle_number: number,
      pickup_location: trip.pickupLocation,
      pickup_time: when,
    },
    text: (guestName) => [
      `Namaste ${guestName}, your driver for ${event.name}:`,
      `Driver: ${trip.driverName}`,
      `Phone: ${trip.driverPhone}`,
      `Car: ${car}`,
      `Car number: ${number}`,
      `Pickup: ${trip.pickupLocation}, ${when}`,
      `Drop: ${trip.dropLocation}`,
    ],
  });

  trip.set("notifications", results);
  await trip.save();
  return results;
}

/** Sends the guests of one room their hotel, room number, room type and check-in time. */
export async function notifyRoomGuests(organizationId: string, roomId: string): Promise<GuestNotification[]> {
  const room = await HotelRoom.findOne({ _id: roomId, organizationId });
  if (!room) throw Errors.notFound("Hotel room");
  const event = await Event.findOne({ _id: room.eventId, organizationId });
  if (!event) throw Errors.notFound("Event");
  // Rooms arranged before the flag existed are recognised by the made-up number's shape.
  if (room.placeholderNumber || /^RM-\d{4}-\d+$/.test(room.roomNumber)) {
    throw Errors.validation("Enter the hotel's real room number first", { roomNumber: ["This number was made up by auto-arrange"] });
  }
  if (!room.assignedGuestIds.length) throw Errors.validation("No guest is assigned to this room", { eventGuestIds: ["Assign a guest first"] });

  const template = await findTemplate(organizationId, event.communication?.roomTemplateId);
  const uses = (name: string) => !!template?.variables.includes(name);
  if (uses("room_type") && !room.roomType) throw Errors.validation("Add the room type first", { roomType: ["Required by your template"] });
  if (uses("check_in") && !room.checkInAt) {
    throw Errors.validation("Add the check-in date and time first", { checkInAt: ["Required by your template"] });
  }
  const checkIn = room.checkInAt ? formatWhen(room.checkInAt, event) : "";

  const results = await sendToGuests({
    organizationId,
    event,
    eventGuestIds: room.assignedGuestIds,
    template,
    noTemplateReason: "Guest has not messaged in the last 24 hours. Choose an approved room template.",
    context: { hotel_name: room.hotelName, room_number: room.roomNumber, room_type: room.roomType ?? "", check_in: checkIn },
    text: (guestName) => [
      `Namaste ${guestName}, your room for ${event.name}:`,
      `Hotel: ${room.hotelName}`,
      `Room number: ${room.roomNumber}`,
      ...(room.roomType ? [`Room type: ${room.roomType}`] : []),
      ...(checkIn ? [`Check-in: ${checkIn}`] : []),
    ],
  });

  room.set("notifications", results);
  await room.save();
  return results;
}
