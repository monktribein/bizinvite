import { Errors } from "../../common/errors/app-error";
import { uploadStoredMediaToWhatsApp } from "../campaigns/media";
import { phoneNumberIdFor, sendSessionToGuest, sendTemplateToGuest } from "../conversations/messaging.service";
import { Conversation } from "../conversations/model";
import { Event, EventDoc } from "../events/model";
import { EventGuest, Guest, GuestDoc, EventGuestDoc } from "../guests/model";
import { communicationBlockReason } from "../guests/service";
import { buildVariableContext } from "../templates/context";
import { Template, TemplateDoc } from "../templates/model";
import { templateSendProblem } from "../templates/service";
import { Driver, TransportTrip } from "./model";

export interface DriverNotification {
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

/**
 * Sends each assigned guest their driver's name, number, car and car photo. Uses the event's
 * approved driver template when set, otherwise a free-form message if WhatsApp allows one.
 * The outcome per guest is stored on the trip so the host can see who has not received it.
 */
export async function notifyTripGuests(organizationId: string, tripId: string): Promise<DriverNotification[]> {
  const trip = await TransportTrip.findOne({ _id: tripId, organizationId });
  if (!trip) throw Errors.notFound("Trip");
  const [driver, event] = await Promise.all([
    Driver.findOne({ _id: trip.driverId, organizationId }),
    Event.findOne({ _id: trip.eventId, organizationId }),
  ]);
  if (!driver || !event) throw Errors.notFound("Trip");

  const invitations: EventGuestDoc[] = await EventGuest.find({ organizationId, eventId: event._id, _id: { $in: trip.eventGuestIds } });
  const template: TemplateDoc | null = event.communication?.driverTemplateId
    ? await Template.findOne({ _id: event.communication.driverTemplateId, organizationId })
    : null;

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

  const when = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: event.timezone || "Asia/Kolkata" }).format(
    trip.landingOrScheduledAt
  );
  const car = vehicleDescription(trip);
  const number = trip.vehicleNumber || "-";

  const results: DriverNotification[] = [];
  for (const invitation of invitations) {
    const result: DriverNotification = { eventGuestId: invitation.id as string, guestName: invitation.name, status: "not_sent", at: new Date() };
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
        const problem = templateSendProblem(template) ?? (template.headerType === "IMAGE" && !photoMediaId ? photoProblem ?? "Template needs a car photo" : null);
        if (problem) {
          result.reason = problem;
          continue;
        }
        await sendTemplateToGuest({
          ...common,
          template,
          headerMedia: template.headerType === "IMAGE" ? { type: "image", id: photoMediaId! } : undefined,
          context: {
            ...buildVariableContext({ event, invitation }),
            driver_name: trip.driverName,
            driver_phone: trip.driverPhone,
            vehicle_details: car,
            vehicle_number: number,
            pickup_location: trip.pickupLocation,
            pickup_time: when,
          },
          purpose: "schedule_update",
        });
      } else {
        const conversation = await Conversation.findOne({ organizationId, mobile: contact.mobile });
        if (!conversation?.lastInboundAt || Date.now() - conversation.lastInboundAt.getTime() > SESSION_WINDOW_MS) {
          result.reason = "Guest has not messaged in the last 24 hours. Choose an approved driver template.";
          continue;
        }
        const care = customerCare(event);
        await sendSessionToGuest({
          ...common,
          imageMediaId: photoMediaId,
          text: [
            `Namaste ${contact.name}, your driver for ${event.name}:`,
            `Driver: ${trip.driverName}`,
            `Phone: ${trip.driverPhone}`,
            `Car: ${car}`,
            `Car number: ${number}`,
            `Pickup: ${trip.pickupLocation}, ${when}`,
            `Drop: ${trip.dropLocation}`,
            ...(care ? [`Customer care: ${care}`] : []),
          ].join("\n"),
          purpose: "confirmation",
        });
      }
      result.status = "sent";
    } catch (err) {
      result.reason = (err as Error).message.slice(0, 300);
    }
  }

  trip.set("notifications", results);
  await trip.save();
  return results;
}
