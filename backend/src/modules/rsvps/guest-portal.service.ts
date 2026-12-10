import type { GuestAuthContext } from "../../common/types/express";
import { Errors } from "../../common/errors/app-error";
import { Event } from "../events/model";
import { EventGuest } from "../guests/model";
import { SystemCardTemplate } from "../invitations/model";
import { getDefaultSystemTemplateForCategory, normalizeTemplateCategory } from "../invitations/system-templates";
import { Organization } from "../organizations/model";
import { EventSession } from "../sessions/model";
import { saveFunctionRsvpSelection } from "./function-rsvp.service";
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
      venue: event.venue,
      hosts: event.hosts ?? [],
      contactPersons: event.contactPersons ?? [],
      dressCode: event.dressCode,
      rsvpConfig: event.rsvpConfig,
      isPastDeadline: Date.now() > event.rsvpDeadline.getTime(),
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
        venueName: s.venueName ?? event.venue?.name,
        venueAddress: s.venueAddress ?? event.venue?.address,
        googleMapsUrl: s.googleMapsUrl ?? event.venue?.googleMapsUrl,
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
