import { Errors } from "../../common/errors/app-error";
import { RESPONDED_RSVP_STATUSES, RSVPStatus } from "../../common/constants/enums";
import type { ActorContext } from "../../common/utils/context";
import { toObjectId } from "../../common/utils/model";
import { searchRegex } from "../../common/utils/text";
import type { Pagination } from "../../common/validators/common";
import { recordAudit } from "../audit";
import { CampaignRecipient } from "../campaigns/model";
import { Event, EventDoc } from "../events/model";
import { EventGuest, EventGuestDoc } from "../guests/model";
import { cancelPendingRemindersForGuests } from "../reminder-rules/service";
import { EventSession } from "../sessions/model";
import { saveFunctionRsvpSelection } from "./function-rsvp.service";
import { FunctionRsvp, FunctionRsvpDoc, GuestRequirement, GuestRequirementDoc, Rsvp, RsvpDoc, RsvpSource } from "./model";
import type { RequirementsInput, UpdateLogisticsInput } from "./schema";
import { sendSessionToGuest } from "../conversations/messaging.service";
import { Guest } from "../guests/model";

/** Which requirement fields each rsvpConfig flag enables. */
const REQUIREMENT_FIELDS: Record<keyof RequirementsInput, keyof NonNullable<EventDoc["rsvpConfig"]>> = {
  dietaryPreference: "collectDietary",
  dietaryNotes: "collectDietary",
  needsAccommodation: "collectAccommodation",
  accommodationNotes: "collectAccommodation",
  needsTransport: "collectTransport",
  arrivalDetails: "collectArrivalDetails",
  specialRequests: "collectSpecialRequests",
};

/** Keeps only the requirement fields the event collects; reports the rest as ignored. */
export function filterRequirements(event: Pick<EventDoc, "rsvpConfig">, requirements: RequirementsInput = {}) {
  const accepted: RequirementsInput = {};
  const ignored: string[] = [];
  for (const [field, value] of Object.entries(requirements) as Array<[keyof RequirementsInput, unknown]>) {
    if (value === undefined) continue;
    if (event.rsvpConfig?.[REQUIREMENT_FIELDS[field]]) (accepted as Record<string, unknown>)[field] = value;
    else ignored.push(field);
  }
  return { accepted, ignored };
}

function requirementDto(r?: GuestRequirementDoc | null) {
  if (!r) return {};
  return {
    dietaryPreference: r.dietaryPreference ?? undefined,
    dietaryNotes: r.dietaryNotes ?? undefined,
    needsAccommodation: r.needsAccommodation ?? undefined,
    accommodationNotes: r.accommodationNotes ?? undefined,
    needsTransport: r.needsTransport ?? undefined,
    arrivalDetails: r.arrivalDetails ?? undefined,
    specialRequests: r.specialRequests ?? undefined,
  };
}

/** Frontend `RSVPRecord`: built from the invitation so guests without a response are included. */
function toRsvpDto(
  invitation: EventGuestDoc,
  rsvp?: RsvpDoc | null,
  requirement?: GuestRequirementDoc | null,
  fnRsvps: FunctionRsvpDoc[] = [],
  sessionNames: Map<string, string> = new Map(),
  deliveryStatus?: string
) {
  const invitationDeliveryStatus =
    invitation.rsvpStatus !== "no_response"
      ? "responded"
      : deliveryStatus === "read" || deliveryStatus === "delivered" || deliveryStatus === "sent"
        ? deliveryStatus
        : invitation.invitedAt
          ? "sent"
          : "not_sent";
  return {
    id: rsvp?.id ?? (invitation.id as string),
    guestId: invitation.id as string,
    guestName: invitation.name,
    guestMobile: invitation.mobile,
    eventId: String(invitation.eventId),
    status: invitation.rsvpStatus,
    invitationDeliveryStatus,
    attendingCount: invitation.rsvpStatus === "attending" ? 1 + invitation.confirmedCompanions : 0,
    companionsCount: invitation.rsvpStatus === "attending" ? invitation.confirmedCompanions : 0,
    allowedCompanions: invitation.allowedCompanions,
    attendingSessionIds: (rsvp?.attendingSessionIds ?? []).map(String),
    functionRsvps: fnRsvps.map((f) => ({
      sessionId: String(f.sessionId),
      sessionName: sessionNames.get(String(f.sessionId)) ?? "Function",
      status: f.status,
      adultsCount: f.adultsCount ?? 0,
      childrenCount: f.childrenCount ?? 0,
      source: f.source,
      respondedAt: f.respondedAt?.toISOString(),
      history: (f.history ?? []).map((h) => ({
        previousStatus: h.previousStatus,
        newStatus: h.newStatus,
        adultsCount: h.adultsCount,
        childrenCount: h.childrenCount,
        changedAt: h.changedAt?.toISOString(),
        source: h.source,
        reason: (h as { reason?: string }).reason ?? undefined,
      })),
    })),
    requirements: requirementDto(requirement),
    /** WhatsApp question the guest is on after "Yes"; "done" when all are answered. */
    questionStep: invitation.rsvpQuestion?.step,
    followUps: (invitation.rsvpFollowUps ?? []).map((f) => ({
      daysBefore: f.daysBefore,
      functionName: f.functionName,
      sentAt: f.sentAt?.toISOString(),
      status: f.status,
      error: f.error ?? undefined,
    })),
    source: rsvp?.source,
    respondedAt: (rsvp?.respondedAt ?? invitation.rsvpResponseTime)?.toISOString(),
    updatedBy: rsvp?.updatedBy ?? undefined,
    history: (rsvp?.history ?? []).map((h) => ({
      previousStatus: h.previousStatus,
      newStatus: h.newStatus,
      changedAt: h.changedAt?.toISOString(),
      changedBy: h.changedBy,
      source: h.source,
      reason: h.reason ?? undefined,
    })),
  };
}

export async function listRsvps(
  organizationId: string,
  filters: { eventId?: string; status?: string; sessionId?: string; search?: string },
  page: Pagination
) {
  const query: Record<string, unknown> = { organizationId };
  if (filters.eventId) query.eventId = filters.eventId;
  if (filters.status) query.rsvpStatus = filters.status;
  if (filters.sessionId) {
    query.$or = [{ invitedSessionIds: filters.sessionId }, { invitedSessionIds: { $size: 0 } }];
  }
  if (filters.search) {
    const searchOr = [{ name: searchRegex(filters.search) }, { mobile: searchRegex(filters.search.replace(/\s/g, "")) }];
    if (query.$or) {
      query.$and = [{ $or: query.$or }, { $or: searchOr }];
      delete query.$or;
    } else {
      query.$or = searchOr;
    }
  }

  const [invitations, total] = await Promise.all([
    EventGuest.find(query)
      .sort({ rsvpResponseTime: -1, name: 1 })
      .skip((page.page - 1) * page.limit)
      .limit(page.limit),
    EventGuest.countDocuments(query),
  ]);
  const ids = invitations.map((i) => i._id);
  const [rsvps, requirements, fnRsvps, sessions, recipients] = await Promise.all([
    Rsvp.find({ organizationId, eventGuestId: { $in: ids } }),
    GuestRequirement.find({ organizationId, eventGuestId: { $in: ids } }),
    FunctionRsvp.find({ organizationId, eventGuestId: { $in: ids } }),
    filters.eventId ? EventSession.find({ organizationId, eventId: filters.eventId }).select("name") : Promise.resolve([]),
    CampaignRecipient.find({ organizationId, eventGuestId: { $in: ids } }).sort({ createdAt: -1 }).select("eventGuestId status"),
  ]);
  const rsvpBy = new Map(rsvps.map((r) => [String(r.eventGuestId), r]));
  const reqBy = new Map(requirements.map((r) => [String(r.eventGuestId), r]));
  const fnBy = new Map<string, FunctionRsvpDoc[]>();
  for (const f of fnRsvps) {
    const k = String(f.eventGuestId);
    const list = fnBy.get(k) ?? [];
    list.push(f);
    fnBy.set(k, list);
  }
  const sessionNames = new Map(sessions.map((s) => [s.id as string, s.name]));
  const deliveryBy = new Map<string, string>();
  for (const rec of recipients) {
    const k = String(rec.eventGuestId);
    if (!deliveryBy.has(k)) deliveryBy.set(k, rec.status);
  }
  return {
    items: invitations.map((i) =>
      toRsvpDto(i, rsvpBy.get(i.id), reqBy.get(i.id), fnBy.get(i.id) ?? [], sessionNames, deliveryBy.get(i.id))
    ),
    total,
  };
}

export async function getRsvpSummary(organizationId: string, eventId?: string) {
  const match: Record<string, unknown> = { organizationId: toObjectId(organizationId), rsvpStatus: { $ne: "cancelled" } };
  if (eventId) match.eventId = toObjectId(eventId);

  const [row] = await EventGuest.aggregate<{
    totalInvited: number;
    attending: number;
    declined: number;
    maybe: number;
    noResponse: number;
    incomplete: number;
    checkedIn: number;
    totalCompanions: number;
    attendingNotCheckedIn: number;
  }>([
    { $match: match },
    {
      $group: {
        _id: null,
        totalInvited: { $sum: 1 },
        attending: { $sum: { $cond: [{ $eq: ["$rsvpStatus", "attending"] }, 1, 0] } },
        declined: { $sum: { $cond: [{ $eq: ["$rsvpStatus", "declined"] }, 1, 0] } },
        maybe: { $sum: { $cond: [{ $eq: ["$rsvpStatus", "maybe"] }, 1, 0] } },
        noResponse: { $sum: { $cond: [{ $eq: ["$rsvpStatus", "no_response"] }, 1, 0] } },
        incomplete: { $sum: { $cond: [{ $eq: ["$rsvpStatus", "incomplete"] }, 1, 0] } },
        checkedIn: { $sum: { $cond: [{ $ne: ["$checkInStatus", "not_checked_in"] }, 1, 0] } },
        totalCompanions: { $sum: { $cond: [{ $eq: ["$rsvpStatus", "attending"] }, "$confirmedCompanions", 0] } },
        attendingNotCheckedIn: {
          $sum: { $cond: [{ $and: [{ $eq: ["$rsvpStatus", "attending"] }, { $eq: ["$checkInStatus", "not_checked_in"] }] }, 1, 0] },
        },
      },
    },
  ]);

  // No-shows only exist once the event is over.
  let noShow = 0;
  if (eventId && row) {
    const event = await Event.findOne({ _id: eventId, organizationId }).select("endDate");
    if (event && event.endDate < new Date()) noShow = row.attendingNotCheckedIn;
  }

  const reqMatch: Record<string, unknown> = { organizationId: toObjectId(organizationId) };
  if (eventId) reqMatch.eventId = toObjectId(eventId);
  const attendingIds = await EventGuest.find({ organizationId, ...(eventId ? { eventId } : {}), rsvpStatus: "attending" }).distinct("_id");
  const [req] = await GuestRequirement.aggregate<Record<string, number>>([
    { $match: { ...reqMatch, eventGuestId: { $in: attendingIds } } },
    {
      $group: {
        _id: null,
        vegetarian: { $sum: { $cond: [{ $eq: ["$dietaryPreference", "vegetarian"] }, 1, 0] } },
        non_vegetarian: { $sum: { $cond: [{ $eq: ["$dietaryPreference", "non_vegetarian"] }, 1, 0] } },
        jain: { $sum: { $cond: [{ $eq: ["$dietaryPreference", "jain"] }, 1, 0] } },
        vegan: { $sum: { $cond: [{ $eq: ["$dietaryPreference", "vegan"] }, 1, 0] } },
        other: { $sum: { $cond: [{ $eq: ["$dietaryPreference", "other"] }, 1, 0] } },
        accommodation: { $sum: { $cond: [{ $eq: ["$needsAccommodation", true] }, 1, 0] } },
        transport: { $sum: { $cond: [{ $eq: ["$needsTransport", true] }, 1, 0] } },
        both: { $sum: { $cond: [{ $and: [{ $eq: ["$needsAccommodation", true] }, { $eq: ["$needsTransport", true] }] }, 1, 0] } },
        neither: { $sum: { $cond: [{ $and: [{ $eq: ["$needsAccommodation", false] }, { $eq: ["$needsTransport", false] }] }, 1, 0] } },
      },
    },
  ]);

  const r = row ?? { totalInvited: 0, attending: 0, declined: 0, maybe: 0, noResponse: 0, incomplete: 0, checkedIn: 0, totalCompanions: 0 };
  return {
    totalInvited: r.totalInvited,
    attending: r.attending,
    declined: r.declined,
    maybe: r.maybe,
    noResponse: r.noResponse,
    incomplete: r.incomplete,
    checkedIn: r.checkedIn,
    noShow,
    expectedFootfall: r.attending + r.totalCompanions,
    totalCompanions: r.totalCompanions,
    dietaryCounts: {
      vegetarian: req?.vegetarian ?? 0,
      non_vegetarian: req?.non_vegetarian ?? 0,
      jain: req?.jain ?? 0,
      vegan: req?.vegan ?? 0,
      other: req?.other ?? 0,
    },
    accommodationRequestedCount: req?.accommodation ?? 0,
    transportRequestedCount: req?.transport ?? 0,
    /** Attending guests by their answer to the accommodation / transportation question. */
    stayCounts: {
      accommodationOnly: (req?.accommodation ?? 0) - (req?.both ?? 0),
      transportOnly: (req?.transport ?? 0) - (req?.both ?? 0),
      both: req?.both ?? 0,
      none: req?.neither ?? 0,
      notAnswered: Math.max(0, r.attending - (req?.accommodation ?? 0) - (req?.transport ?? 0) + (req?.both ?? 0) - (req?.neither ?? 0)),
    },
  };
}

export interface SetRsvpInput {
  status: RSVPStatus;
  count?: number;
  attendingSessionIds?: string[];
  functions?: Array<{ sessionId: string; status: "attending" | "declined" | "maybe"; adultsCount: number; childrenCount: number }>;
  requirements?: RequirementsInput;
  source: RsvpSource;
  reason?: string;
}

/**
 * Single entry point for every RSVP change (staff correction or WhatsApp reply).
 * Applies companion limits and requirement configuration, keeps history, and stops
 * pending reminders once the guest has responded.
 */
export async function setRsvp(actor: ActorContext, eventGuestId: string, input: SetRsvpInput) {
  const invitation = await EventGuest.findOne({ _id: eventGuestId, organizationId: actor.organizationId });
  if (!invitation) throw Errors.notFound("Guest");
  if (invitation.rsvpStatus === "cancelled") throw Errors.conflict("This guest has been removed from the event");
  const event = await Event.findOne({ _id: invitation.eventId, organizationId: actor.organizationId });
  if (!event) throw Errors.notFound("Event");
  if (event.status === "cancelled") throw Errors.conflict("This event has been cancelled");

  if (input.functions?.length) {
    const assignedSessions = await EventSession.find({
      organizationId: actor.organizationId,
      eventId: event._id,
      status: { $ne: "cancelled" },
      ...(invitation.invitedSessionIds?.length ? { _id: { $in: invitation.invitedSessionIds } } : {}),
    }).sort({ startTime: 1 });
    await saveFunctionRsvpSelection({
      organizationId: actor.organizationId,
      event,
      invitation,
      assignedSessions,
      functions: input.functions,
      source: input.source,
      changedBy: actor.userName ?? actor.userId ?? "Staff",
      actor,
      reason: input.reason,
    });
    const [updatedInv, updatedRsvp, updatedReq, updatedFns, allSessions] = await Promise.all([
      EventGuest.findOne({ _id: invitation._id, organizationId: actor.organizationId }),
      Rsvp.findOne({ organizationId: actor.organizationId, eventGuestId: invitation._id }),
      GuestRequirement.findOne({ organizationId: actor.organizationId, eventGuestId: invitation._id }),
      FunctionRsvp.find({ organizationId: actor.organizationId, eventGuestId: invitation._id }),
      EventSession.find({ organizationId: actor.organizationId, eventId: event._id }).select("name"),
    ]);
    const sessionNames = new Map(allSessions.map((s) => [s.id as string, s.name]));
    return {
      record: toRsvpDto(updatedInv ?? invitation, updatedRsvp, updatedReq, updatedFns, sessionNames),
      ignoredRequirements: [] as string[],
    };
  }

  let companions = invitation.confirmedCompanions;
  if (input.status === "attending") {
    if (input.count !== undefined) {
      if (input.count < 1) throw Errors.validation("Attending count must include the guest", { count: ["Must be at least 1"] });
      companions = input.count - 1;
    }
    if (companions > invitation.allowedCompanions) {
      throw Errors.validation(`This guest may bring at most ${invitation.allowedCompanions} companion(s)`, {
        count: [`Maximum is ${invitation.allowedCompanions + 1} including the guest`],
      });
    }
  } else {
    companions = 0;
  }

  if (input.attendingSessionIds?.length) {
    const n = await EventSession.countDocuments({ organizationId: actor.organizationId, eventId: event._id, _id: { $in: input.attendingSessionIds } });
    if (n !== new Set(input.attendingSessionIds).size) throw Errors.validation("Unknown session", { attendingSessionIds: ["Unknown session"] });
  }

  const previousStatus = invitation.rsvpStatus;
  const previousCount = previousStatus === "attending" ? 1 + invitation.confirmedCompanions : 0;
  const now = new Date();
  invitation.rsvpStatus = input.status;
  invitation.confirmedCompanions = companions;
  invitation.rsvpResponseTime = now;

  const responded = RESPONDED_RSVP_STATUSES.includes(input.status);
  if (responded && !["opted_out", "failed"].includes(invitation.reminderStatus)) invitation.reminderStatus = "suppressed";
  await invitation.save();

  const changedBy = actor.userName ?? "system";
  const rsvp = await Rsvp.findOneAndUpdate(
    { organizationId: actor.organizationId, eventGuestId: invitation._id },
    {
      $set: {
        eventId: event._id,
        guestId: invitation.guestId,
        status: input.status,
        attendingCount: input.status === "attending" ? companions + 1 : 0,
        companionsCount: companions,
        source: input.source,
        respondedAt: now,
        updatedBy: changedBy,
        ...(input.attendingSessionIds ? { attendingSessionIds: input.attendingSessionIds } : {}),
      },
      $push: {
        history: {
          $each: [
            {
              previousStatus,
              newStatus: input.status,
              previousCount,
              newCount: input.status === "attending" ? companions + 1 : 0,
              changedAt: now,
              changedBy,
              source: input.source,
              reason: input.reason,
            },
          ],
          $slice: -50,
        },
      },
      $setOnInsert: { organizationId: actor.organizationId, eventGuestId: invitation._id },
    },
    { upsert: true, new: true }
  );

  const { accepted, ignored } = filterRequirements(event, input.requirements);
  let requirement: GuestRequirementDoc | null = null;
  if (Object.keys(accepted).length) {
    requirement = await GuestRequirement.findOneAndUpdate(
      { organizationId: actor.organizationId, eventGuestId: invitation._id },
      { $set: { ...accepted, eventId: event._id }, $setOnInsert: { organizationId: actor.organizationId, eventGuestId: invitation._id } },
      { upsert: true, new: true }
    );
  } else {
    requirement = await GuestRequirement.findOne({ organizationId: actor.organizationId, eventGuestId: invitation._id });
  }

  if (responded) {
    await cancelPendingRemindersForGuests(actor.organizationId, [invitation.id], "rsvp_received");
    if (input.source === "whatsapp_quick_reply" || input.source === "guest_portal") {
      await CampaignRecipient.updateMany(
        { organizationId: actor.organizationId, eventGuestId: invitation._id, status: { $in: ["sent", "delivered"] } },
        { $set: { status: "read", readAt: now } }
      );
    }
  }

  await recordAudit(actor, {
    action: input.source === "manual_staff_entry" || input.source === "phone_call" ? "rsvp.manual_update" : "rsvp.guest_response",
    resourceType: "rsvp",
    resourceId: invitation.id,
    details: `${invitation.name}: ${previousStatus} → ${input.status}${input.status === "attending" ? ` (${companions + 1} pax)` : ""}`,
    metadata: { source: input.source, previousStatus, status: input.status, companions, reason: input.reason, ignoredRequirements: ignored },
  });

  return { record: toRsvpDto(invitation, rsvp, requirement), ignoredRequirements: ignored };
}

/** Function-wise RSVP breakdown (invited, attending, declined, maybe, pending, pax counts). */
export async function getFunctionRsvpSummary(organizationId: string, eventId: string) {
  const [sessions, invitations, functionRsvps] = await Promise.all([
    EventSession.find({ organizationId, eventId }).sort({ startTime: 1 }),
    EventGuest.find({ organizationId, eventId, rsvpStatus: { $ne: "cancelled" } }).select("_id invitedSessionIds"),
    FunctionRsvp.find({ organizationId, eventId }),
  ]);

  const bySession = new Map<string, typeof functionRsvps>();
  for (const fr of functionRsvps) {
    const sid = String(fr.sessionId);
    const list = bySession.get(sid) ?? [];
    list.push(fr);
    bySession.set(sid, list);
  }

  return sessions.map((s) => {
    const sid = s.id as string;
    const invitedCount = invitations.filter(
      (inv) => !inv.invitedSessionIds?.length || inv.invitedSessionIds.some((id) => String(id) === sid)
    ).length;
    const rows = bySession.get(sid) ?? [];
    const attending = rows.filter((r) => r.status === "attending");
    const declined = rows.filter((r) => r.status === "declined");
    const maybe = rows.filter((r) => r.status === "maybe");
    const confirmedToday = rows.filter((r) => r.dailyAttendanceStatus === "attending").length;
    const adultsCount = attending.reduce((sum, r) => sum + (r.adultsCount ?? 1), 0);
    const childrenCount = attending.reduce((sum, r) => sum + (r.childrenCount ?? 0), 0);

    return {
      sessionId: sid,
      name: s.name,
      startTime: s.startTime.toISOString(),
      status: s.status ?? "scheduled",
      invitedCount,
      attendingCount: attending.length,
      declinedCount: declined.length,
      maybeCount: maybe.length,
      pendingCount: Math.max(0, invitedCount - attending.length - declined.length - maybe.length),
      adultsCount,
      childrenCount,
      confirmedTodayCount: confirmedToday,
    };
  });
}

/** Organizer rooming & transport list for an event. */
export async function listLogistics(organizationId: string, eventId: string) {
  const [requirements, invitations] = await Promise.all([
    GuestRequirement.find({
      organizationId,
      eventId,
      $or: [{ needsAccommodation: true }, { needsTransport: true }],
    }),
    EventGuest.find({ organizationId, eventId, rsvpStatus: { $ne: "cancelled" } }).select("_id name mobile category isVip"),
  ]);

  const invMap = new Map(invitations.map((i) => [i.id as string, i]));
  return requirements
    .map((r) => {
      const inv = invMap.get(String(r.eventGuestId));
      if (!inv) return null;
      return {
        eventGuestId: String(r.eventGuestId),
        guestName: inv.name,
        guestMobile: inv.mobile,
        category: inv.category,
        isVip: inv.isVip,
        adultsCount: r.adultsCount ?? 1,
        childrenCount: r.childrenCount ?? 0,
        needsAccommodation: Boolean(r.needsAccommodation),
        accommodationStatus: r.accommodationStatus ?? "none",
        accommodationCheckIn: r.accommodationCheckIn?.toISOString(),
        accommodationCheckOut: r.accommodationCheckOut?.toISOString(),
        assignedHotel: r.assignedHotel ?? undefined,
        assignedRoom: r.assignedRoom ?? undefined,
        needsTransport: Boolean(r.needsTransport),
        transportStatus: r.transportStatus ?? "none",
        pickupLocation: r.pickupLocation ?? undefined,
        pickupTime: r.pickupTime?.toISOString(),
        assignedVehicle: r.assignedVehicle ?? undefined,
        assignedDriver: r.assignedDriver ?? undefined,
      };
    })
    .filter(Boolean);
}

/** Organizer updates accommodation/transport status (requested -> assigned -> confirmed) and optionally notifies guest. */
export async function updateGuestLogistics(actor: ActorContext, eventGuestId: string, input: UpdateLogisticsInput) {
  const invitation = await EventGuest.findOne({ _id: eventGuestId, organizationId: actor.organizationId });
  if (!invitation) throw Errors.notFound("Guest");

  const { notifyGuest, ...fields } = input;
  const reqDoc = await GuestRequirement.findOneAndUpdate(
    { organizationId: actor.organizationId, eventGuestId: invitation._id },
    {
      $set: { ...fields, eventId: invitation.eventId },
      $setOnInsert: { organizationId: actor.organizationId, eventGuestId: invitation._id },
    },
    { upsert: true, new: true }
  );

  await recordAudit(actor, {
    action: "rsvp.logistics_updated",
    resourceType: "rsvp",
    resourceId: invitation.id,
    details: `Updated logistics for ${invitation.name}`,
    metadata: fields,
  });

  if (notifyGuest && (input.accommodationStatus === "confirmed" || input.transportStatus === "confirmed")) {
    const contact = await Guest.findOne({ _id: invitation.guestId, organizationId: actor.organizationId });
    if (contact && !contact.optedOut && !contact.communicationSuppressed) {
      const parts: string[] = [`Namaste ${invitation.name}, your event arrangements have been confirmed:`];
      if (reqDoc.accommodationStatus === "confirmed" && reqDoc.assignedHotel) {
        parts.push(`Accommodation: ${reqDoc.assignedHotel}${reqDoc.assignedRoom ? ` (Room ${reqDoc.assignedRoom})` : ""}`);
      }
      if (reqDoc.transportStatus === "confirmed" && reqDoc.assignedVehicle) {
        parts.push(`Transport: ${reqDoc.assignedVehicle}${reqDoc.assignedDriver ? ` (${reqDoc.assignedDriver})` : ""}`);
      }
      await sendSessionToGuest({
        organizationId: actor.organizationId,
        mobile: contact.mobile,
        guestName: contact.name,
        guestId: contact._id,
        eventGuestId: invitation._id,
        eventId: invitation.eventId,
        purpose: "reply",
        text: parts.join("\n"),
      }).catch(() => undefined);
    }
  }

  return reqDoc.toJSON();
}
