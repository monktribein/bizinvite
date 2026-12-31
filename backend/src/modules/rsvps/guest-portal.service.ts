import type { GuestAuthContext } from "../../common/types/express";
import { Errors } from "../../common/errors/app-error";
import { Event } from "../events/model";
import { EventGuest } from "../guests/model";
import { SystemCardTemplate } from "../invitations/model";
import { getDefaultSystemTemplateForCategory, normalizeTemplateCategory } from "../invitations/system-templates";
import { Organization } from "../organizations/model";
import { EventSession } from "../sessions/model";
import { saveFunctionRsvpSelection } from "./function-rsvp.service";
import { Driver, HotelRoom, TransportTrip } from "../logistics/model";
import { openCampaignMediaStream } from "../campaigns/media";
import { renderFunctionCard } from "../invitations/function-card";
import { functionPlace, mapLink } from "../../common/utils/maps";
import { FunctionRsvp, GuestRequirement } from "./model";
import type { GuestPortalRsvpInput } from "./schema";

async function loadPortalEntities(auth: GuestAuthContext) {
  const [event, invitation, org] = await Promise.all([
    Event.findOne({ _id: auth.eventId, organizationId: auth.organizationId }),
    EventGuest.findOne({ _id: auth.eventGuestId, eventId: auth.eventId, organizationId: auth.organizationId }),
    Organization.findById(auth.organizationId).select("name"),
  ]);
  if (!event || !invitation) throw Errors.notFound("Invitation");

  const sessionQuery: Record<string, unknown> = {
    organizationId: auth.organizationId,
    eventId: auth.eventId,
    status: { $ne: "cancelled" },
  };
  if (invitation.invitedSessionIds?.length) {
    sessionQuery._id = { $in: invitation.invitedSessionIds };
  }
  const sessions = await EventSession.find(sessionQuery).sort({ startTime: 1 });
  return { event, invitation, org, sessions };
}

/** A guest's trips with the driver's car, without anything about the other passengers. */
async function guestTrips(organizationId: string, eventGuestId: unknown) {
  const trips = await TransportTrip.find({ organizationId, eventGuestIds: eventGuestId, status: { $ne: "cancelled" } })
    .select("-eventGuestIds -notifications -notes")
    .sort({ landingOrScheduledAt: 1 })
    .lean();
  const drivers = await Driver.find({ organizationId, _id: { $in: trips.map((t) => t.driverId) } });
  const withPhoto = new Set(drivers.filter((d) => d.photoFileId).map((d) => String(d._id)));
  return trips.map((t) => ({ ...t, hasVehiclePhoto: withPhoto.has(String(t.driverId)) }));
}

/** The card image for a function on this guest's invitation. */
export async function getGuestFunctionCard(auth: GuestAuthContext, sessionId: string) {
  const { event, invitation, sessions } = await loadPortalEntities(auth);
  const session = sessions.find((s) => s.id === sessionId);
  if (!session) throw Errors.notFound("Function");
  return renderFunctionCard({ event, session, guestName: invitation.name });
}

/** Photo of the car assigned to one of this guest's trips. */
export async function getGuestVehiclePhoto(auth: GuestAuthContext, tripId: string) {
  const { invitation } = await loadPortalEntities(auth);
  const trip = await TransportTrip.findOne({ _id: tripId, organizationId: auth.organizationId, eventGuestIds: invitation._id });
  const driver = trip ? await Driver.findOne({ _id: trip.driverId, organizationId: auth.organizationId }) : null;
  if (!driver?.photoFileId) throw Errors.notFound("Car photo");
  return openCampaignMediaStream(auth.organizationId, String(driver.photoFileId));
}

export async function getGuestPortal(auth: GuestAuthContext) {
  const { event, invitation, org, sessions } = await loadPortalEntities(auth);

  const [functionRsvps, requirement, sysTemplate] = await Promise.all([
    FunctionRsvp.find({ organizationId: auth.organizationId, eventGuestId: invitation._id }),
    GuestRequirement.findOne({ organizationId: auth.organizationId, eventGuestId: invitation._id }),
    event.invitationCard?.templateId
      ? SystemCardTemplate.findById(event.invitationCard.templateId)
      : getDefaultSystemTemplateForCategory(event.category),
  ]);

  const rsvpBySession = new Map(functionRsvps.map((fr) => [String(fr.sessionId), fr]));

  return {
    organizationName: org?.name ?? "Aamantra",
    guest: {
      id: invitation.id as string,
      name: invitation.name,
      allowedCompanions: invitation.allowedCompanions,
      rsvpStatus: invitation.rsvpStatus,
      rsvpResponseTime: invitation.rsvpResponseTime?.toISOString(),
    },
    event: {
      id: event.id as string,
      name: event.name,
      category: event.category,
      description: event.description,
      startDate: event.startDate.toISOString(),
      endDate: event.endDate.toISOString(),
      rsvpDeadline: event.rsvpDeadline.toISOString(),
      timezone: event.timezone,
      venue: {
        name: event.venue?.name,
        address: event.venue?.address,
        city: event.venue?.city,
        gateNotes: event.venue?.gateNotes,
        googleMapsUrl: mapLink(event.venue ?? {}),
      },
      hosts: event.hosts ?? [],
      contactPersons: event.contactPersons ?? [],
      dressCode: event.dressCode,
      rsvpConfig: event.rsvpConfig,
      /** Guests can answer until the last function they are invited to has started. */
      isPastDeadline: sessions.length ? sessions.every((s) => s.startTime.getTime() <= Date.now()) : event.endDate.getTime() < Date.now(),
      invitationCard: event.invitationCard ?? undefined,
      systemTemplate: sysTemplate
        ? {
            id: sysTemplate.id as string,
            slug: sysTemplate.slug,
            name: sysTemplate.name,
            category: normalizeTemplateCategory(event.category),
            layoutId: sysTemplate.layoutId,
            theme: sysTemplate.theme,
          }
        : undefined,
    },
    functions: sessions.map((s) => {
      const fr = rsvpBySession.get(s.id as string);
      return {
        id: s.id as string,
        name: s.name,
        description: s.description ?? undefined,
        startTime: s.startTime.toISOString(),
        endTime: s.endTime.toISOString(),
        venueName: functionPlace(s, event.venue).name,
        venueAddress: functionPlace(s, event.venue).address,
        googleMapsUrl: functionPlace(s, event.venue).mapUrl,
        dressCode: s.dressCode ?? event.dressCode,
        rsvpStatus: fr?.status ?? "pending",
        adultsCount: fr?.adultsCount ?? 1,
        childrenCount: fr?.childrenCount ?? 0,
        dailyAttendanceStatus: fr?.dailyAttendanceStatus ?? "pending",
      };
    }),
    logistics: {
      adultsCount: requirement?.adultsCount ?? 1,
      childrenCount: requirement?.childrenCount ?? 0,
      needsAccommodation: requirement?.needsAccommodation ?? false,
      accommodationStatus: requirement?.accommodationStatus ?? "none",
      accommodationNotes: requirement?.accommodationNotes ?? undefined,
      accommodationCheckIn: requirement?.accommodationCheckIn?.toISOString(),
      accommodationCheckOut: requirement?.accommodationCheckOut?.toISOString(),
      assignedHotel: requirement?.assignedHotel ?? undefined,
      assignedRoom: requirement?.assignedRoom ?? undefined,
      needsTransport: requirement?.needsTransport ?? false,
      transportStatus: requirement?.transportStatus ?? "none",
      pickupLocation: requirement?.pickupLocation ?? undefined,
      pickupTime: requirement?.pickupTime?.toISOString(),
      assignedVehicle: requirement?.assignedVehicle ?? undefined,
      assignedDriver: requirement?.assignedDriver ?? undefined,
      arrivalDetails: requirement?.arrivalDetails ?? undefined,
      specialRequests: requirement?.specialRequests ?? undefined,
      returnTransportChoice: requirement?.returnTransportChoice ?? "pending",
      reachedHomeAt: requirement?.reachedHomeAt?.toISOString(),
      departureNotificationSentAt: requirement?.departureNotificationSentAt?.toISOString(),
      departureDropRequested: requirement?.departureDropRequested ?? false,
      departureDropTime: requirement?.departureDropTime?.toISOString(),
      departureDropLocation: requirement?.departureDropLocation ?? undefined,
      trips: await guestTrips(auth.organizationId, invitation._id),
    },
  };
}

export async function submitGuestPortalRsvp(auth: GuestAuthContext, input: GuestPortalRsvpInput) {
  const { event, invitation, sessions } = await loadPortalEntities(auth);
  const now = new Date();

  await saveFunctionRsvpSelection({
    organizationId: auth.organizationId,
    event,
    invitation,
    assignedSessions: sessions,
    functions: input.functions,
    source: "guest_portal",
    changedBy: invitation.name,
    now,
  });

  // Save accommodation & transport requests (never confirmed by the guest; starts as "requested").
  const existingReq = await GuestRequirement.findOne({ organizationId: auth.organizationId, eventGuestId: invitation._id });
  const accStatus =
    input.needsAccommodation === true
      ? existingReq?.accommodationStatus === "assigned" || existingReq?.accommodationStatus === "confirmed"
        ? existingReq.accommodationStatus
        : "requested"
      : input.needsAccommodation === false
        ? "none"
        : existingReq?.accommodationStatus ?? "none";

  const trStatus =
    input.needsTransport === true
      ? existingReq?.transportStatus === "assigned" || existingReq?.transportStatus === "confirmed"
        ? existingReq.transportStatus
        : "requested"
      : input.needsTransport === false
        ? "none"
        : existingReq?.transportStatus ?? "none";

  await GuestRequirement.findOneAndUpdate(
    { organizationId: auth.organizationId, eventGuestId: invitation._id },
    {
      $set: {
        eventId: event._id,
        ...(input.adultsCount !== undefined ? { adultsCount: input.adultsCount } : {}),
        ...(input.childrenCount !== undefined ? { childrenCount: input.childrenCount } : {}),
        ...(input.needsAccommodation !== undefined ? { needsAccommodation: input.needsAccommodation, accommodationStatus: accStatus } : {}),
        ...(input.accommodationNotes !== undefined ? { accommodationNotes: input.accommodationNotes } : {}),
        ...(input.accommodationCheckIn ? { accommodationCheckIn: new Date(input.accommodationCheckIn) } : {}),
        ...(input.accommodationCheckOut ? { accommodationCheckOut: new Date(input.accommodationCheckOut) } : {}),
        ...(input.needsTransport !== undefined ? { needsTransport: input.needsTransport, transportStatus: trStatus } : {}),
        ...(input.pickupLocation !== undefined ? { pickupLocation: input.pickupLocation } : {}),
        ...(input.pickupTime ? { pickupTime: new Date(input.pickupTime) } : {}),
        ...(input.arrivalDetails !== undefined ? { arrivalDetails: input.arrivalDetails } : {}),
        ...(input.specialRequests !== undefined ? { specialRequests: input.specialRequests } : {}),
      },
      $setOnInsert: { organizationId: auth.organizationId, eventGuestId: invitation._id },
    },
    { upsert: true, new: true }
  );

  return getGuestPortal(auth);
}

export async function confirmGuestAccommodation(auth: GuestAuthContext) {
  const { invitation } = await loadPortalEntities(auth);
  const now = new Date();
  await GuestRequirement.findOneAndUpdate(
    { organizationId: auth.organizationId, eventGuestId: invitation._id },
    { $set: { eventId: invitation.eventId, needsAccommodation: true, accommodationStatus: "confirmed" } },
    { upsert: true }
  );
  await HotelRoom.updateMany(
    { organizationId: auth.organizationId, eventId: invitation.eventId, assignedGuestIds: invitation._id },
    { $set: { guestConfirmedAt: now, guestConfirmedByName: "Guest" } }
  );
  return { confirmed: true, confirmedAt: now.toISOString() };
}

export async function confirmGuestTripStage(auth: GuestAuthContext, tripId: string, stage: "picked_up" | "dropped") {
  const { invitation } = await loadPortalEntities(auth);
  const trip = await TransportTrip.findOne({
    _id: tripId,
    organizationId: auth.organizationId,
    eventGuestIds: invitation._id,
  });
  if (!trip) throw Errors.notFound("Transport trip");
  const now = new Date();
  if (stage === "picked_up") {
    trip.set({ guestConfirmedPickupAt: now, status: trip.status === "scheduled" ? "picked_up" : trip.status, pickedUpAt: trip.pickedUpAt ?? now });
  } else {
    trip.set({ guestConfirmedDropAt: now, status: "dropped", droppedAt: trip.droppedAt ?? now });
  }
  await trip.save();
  return trip.toJSON();
}

export async function submitGuestReturnChoice(
  auth: GuestAuthContext,
  input: {
    choice: "personal_or_friend" | "reached_home" | "requested_organizer_drop";
    departureDropTime?: string;
    departureDropLocation?: string;
  }
) {
  const { invitation } = await loadPortalEntities(auth);
  const now = new Date();
  const patch: Record<string, unknown> = {
    eventId: invitation.eventId,
    returnTransportChoice: input.choice,
  };
  if (input.choice === "reached_home") {
    patch.reachedHomeAt = now;
    patch.needsTransport = false;
    patch.departureDropRequested = false;
  } else if (input.choice === "personal_or_friend") {
    patch.departureDropRequested = false;
  } else if (input.choice === "requested_organizer_drop") {
    patch.departureDropRequested = true;
    patch.needsTransport = true;
    patch.transportStatus = "requested";
    if (input.departureDropTime) patch.departureDropTime = new Date(input.departureDropTime);
    if (input.departureDropLocation) patch.departureDropLocation = input.departureDropLocation;
  }
  await GuestRequirement.findOneAndUpdate(
    { organizationId: auth.organizationId, eventGuestId: invitation._id },
    { $set: patch },
    { upsert: true }
  );
  return { saved: true, choice: input.choice };
}
