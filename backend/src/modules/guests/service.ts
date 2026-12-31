import { Errors } from "../../common/errors/app-error";
import type { ActorContext } from "../../common/utils/context";
import { isDuplicateKeyError, toObjectId } from "../../common/utils/model";
import { normalizeMobile } from "../../common/utils/mobile";
import { searchRegex } from "../../common/utils/text";
import type { Pagination } from "../../common/validators/common";
import { recordAudit } from "../audit";
import { assertGuestCapacity } from "../billing/entitlements.service";
import { findEventOrThrow } from "../events/service";
import { HotelRoom, TransportTrip } from "../logistics/model";
import { FunctionRsvp, GuestRequirement, Rsvp } from "../rsvps/model";
import { GuestGroup } from "../guest-groups/model";
import { Organization } from "../organizations/model";
import { cancelPendingRemindersForGuests } from "../reminder-rules/service";
import { cancelRemovedFunctions, notifyAddedFunctions } from "../rsvps/schedule-updates.service";
import { EventSession } from "../sessions/model";
import { recordConsent } from "./consent.service";
import { EventGuest, EventGuestDoc, Guest, GuestDoc } from "./model";
import { guestRepository } from "./repository";
import type { BulkAssignSessionsInput, CreateGuestInput, ListGuestsFilters, UpdateGuestInput } from "./schema";

/** Frontend `Guest` shape: one invitation joined with its contact. */
export function toGuestDto(invitation: EventGuestDoc, contact: GuestDoc | undefined, groupName?: string) {
  return {
    id: invitation.id as string,
    contactId: String(invitation.guestId),
    organizationId: String(invitation.organizationId),
    eventId: String(invitation.eventId),
    name: invitation.name,
    mobile: invitation.mobile,
    email: contact?.email ?? undefined,
    groupId: invitation.groupId ? String(invitation.groupId) : undefined,
    familyGroupName: groupName,
    category: invitation.category,
    isVip: invitation.isVip,
    city: contact?.city ?? undefined,
    preferredLanguage: contact?.preferredLanguage ?? "English",
    invitedSessionIds: (invitation.invitedSessionIds ?? []).map(String),
    allowedCompanions: invitation.allowedCompanions,
    confirmedCompanions: invitation.confirmedCompanions,
    relationshipWithHost: contact?.relationshipWithHost ?? undefined,
    assignedRelationshipManager: contact?.assignedRelationshipManager ?? undefined,
    consentSource: contact?.consentSource ?? "manual_entry",
    consentTimestamp: contact?.consentTimestamp?.toISOString(),
    optedOut: contact?.optedOut ?? false,
    communicationSuppressed: contact?.communicationSuppressed ?? false,
    mobileValid: contact?.mobileValid ?? true,
    invitedAt: invitation.invitedAt?.toISOString(),
    lastInvitedAt: (invitation.lastInvitedAt ?? invitation.invitedAt)?.toISOString(),
    invitationSentCount: invitation.invitationSentCount ?? (invitation.invitedAt ? 1 : 0),
    invitationStatus:
      invitation.invitedAt || (invitation.invitationSentCount ?? 0) > 0 ? ("sent" as const) : ("not_invited" as const),
    rsvpStatus: invitation.rsvpStatus,
    rsvpResponseTime: invitation.rsvpResponseTime?.toISOString(),
    reminderStatus: invitation.reminderStatus,
    checkInStatus: invitation.checkInStatus,
    checkedInAt: invitation.checkedInAt?.toISOString(),
    checkedInCount: invitation.checkedInCount,
    notes: invitation.notes ?? undefined,
    createdAt: (invitation.get("createdAt") as Date).toISOString(),
    updatedAt: (invitation.get("updatedAt") as Date).toISOString(),
  };
}

export type GuestDto = ReturnType<typeof toGuestDto>;

/** Why messages must not be sent to this contact, or null when sending is allowed. */
export function communicationBlockReason(contact: Pick<GuestDoc, "optedOut" | "communicationSuppressed" | "mobileValid"> | null | undefined) {
  if (!contact) return "contact_missing";
  if (contact.optedOut) return "opted_out";
  if (contact.communicationSuppressed) return "suppressed";
  if (contact.mobileValid === false) return "invalid_mobile";
  return null;
}

export async function defaultCountryCode(organizationId: string): Promise<string> {
  const org = await Organization.findById(organizationId).select("settings");
  return org?.settings?.defaultCountryCode ?? "91";
}

async function assertSessions(organizationId: string, eventId: string, sessionIds: string[] | undefined) {
  if (!sessionIds?.length) return;
  const count = await EventSession.countDocuments({ organizationId, eventId, _id: { $in: sessionIds } });
  if (count !== new Set(sessionIds).size) {
    throw Errors.validation("One or more sessions do not belong to this event", { invitedSessionIds: ["Unknown session"] });
  }
}

async function assertGroup(organizationId: string, eventId: string, groupId: string | null | undefined) {
  if (!groupId) return;
  if (!(await GuestGroup.exists({ _id: groupId, organizationId, eventId }))) {
    throw Errors.validation("Guest group not found for this event", { groupId: ["Guest group not found"] });
  }
}

export async function listGuests(organizationId: string, filters: ListGuestsFilters, page: Pagination) {
  const query: Record<string, unknown> = { organizationId };
  if (filters.eventId) query.eventId = filters.eventId;
  if (filters.category) query.category = filters.category;
  if (filters.isVip !== undefined) query.isVip = filters.isVip;
  // Deleted (withdrawn) guests are kept for history but only listed when asked for.
  query.rsvpStatus = filters.rsvpStatus ?? { $ne: "cancelled" };
  if (filters.checkInStatus) query.checkInStatus = filters.checkInStatus;
  if (filters.groupId) query.groupId = filters.groupId;
  if (filters.search) {
    const digits = filters.search.replace(/\D/g, "");
    query.$or = [{ name: searchRegex(filters.search) }, ...(digits.length >= 3 ? [{ mobile: searchRegex(digits) }] : [])];
  }

  const [invitations, total] = await Promise.all([
    EventGuest.find(query)
      .sort({ name: 1 })
      .skip((page.page - 1) * page.limit)
      .limit(page.limit),
    EventGuest.countDocuments(query),
  ]);
  const { contacts, groupNames } = await guestRepository.hydrate(organizationId, invitations);
  const items = invitations.map((i) =>
    toGuestDto(i, contacts.get(String(i.guestId)), i.groupId ? groupNames.get(String(i.groupId)) : undefined)
  );
  return { items, total };
}

export async function getGuest(organizationId: string, eventGuestId: string) {
  const invitation = await guestRepository.findInvitation(organizationId, eventGuestId);
  if (!invitation) throw Errors.notFound("Guest");
  const { contacts, groupNames } = await guestRepository.hydrate(organizationId, [invitation]);
  return toGuestDto(invitation, contacts.get(String(invitation.guestId)), invitation.groupId ? groupNames.get(String(invitation.groupId)) : undefined);
}

export async function createGuest(actor: ActorContext, input: CreateGuestInput) {
  const event = await findEventOrThrow(actor.organizationId, input.eventId);
  await assertGuestCapacity(actor.organizationId, input.eventId, 1);
  const mobile = normalizeMobile(input.mobile, await defaultCountryCode(actor.organizationId));
  if (!mobile.valid) throw Errors.validation("Invalid mobile number", { mobile: [mobile.error] });
  await assertSessions(actor.organizationId, input.eventId, input.invitedSessionIds);
  await assertGroup(actor.organizationId, input.eventId, input.groupId);

  const contactFields = {
    name: input.name,
    email: input.email,
    category: input.category,
    isVip: input.isVip,
    city: input.city,
    preferredLanguage: input.preferredLanguage,
    relationshipWithHost: input.relationshipWithHost,
    assignedRelationshipManager: input.assignedRelationshipManager,
  };
  const definedContactFields = Object.fromEntries(Object.entries(contactFields).filter(([, v]) => v !== undefined));

  let contact = await guestRepository.findContactByMobile(actor.organizationId, mobile.e164);
  let createdContact = false;
  if (contact) {
    const existingInvitation = await guestRepository.findInvitationForEvent(actor.organizationId, event.id, contact.id);
    if (existingInvitation && existingInvitation.rsvpStatus !== "cancelled") {
      throw Errors.conflict(`A guest with mobile ${mobile.e164} is already on this event`, {
        existingGuestId: existingInvitation.id,
        existingGuestName: existingInvitation.name,
      });
    }
    contact.set(definedContactFields);
    await contact.save();
  } else {
    try {
      contact = await Guest.create({
        ...definedContactFields,
        organizationId: actor.organizationId,
        mobile: mobile.e164,
        consentSource: "manual_entry",
        consentTimestamp: new Date(),
      });
      createdContact = true;
    } catch (err) {
      if (isDuplicateKeyError(err)) throw Errors.conflict(`A guest with mobile ${mobile.e164} already exists`);
      throw err;
    }
  }

  const invitationFields = {
    groupId: input.groupId ?? undefined,
    name: contact.name,
    mobile: contact.mobile,
    category: contact.category,
    isVip: contact.isVip,
    invitedSessionIds: input.invitedSessionIds,
    allowedCompanions: input.allowedCompanions,
    notes: input.notes,
  };
  let invitation: EventGuestDoc;
  try {
    // Adding a deleted guest again starts their invitation afresh.
    const deleted = await EventGuest.findOne({ organizationId: actor.organizationId, eventId: event._id, guestId: contact._id });
    if (deleted) {
      await restoreInvitations(actor.organizationId, [deleted.id as string]);
      await EventGuest.updateOne({ _id: deleted._id, organizationId: actor.organizationId }, { $set: invitationFields });
      invitation = (await guestRepository.findInvitation(actor.organizationId, deleted.id as string))!;
    } else {
      invitation = await EventGuest.create({
        ...invitationFields,
        organizationId: actor.organizationId,
        eventId: event._id,
        guestId: contact._id,
      });
    }
  } catch (err) {
    if (isDuplicateKeyError(err)) throw Errors.conflict(`A guest with mobile ${mobile.e164} is already on this event`);
    throw err;
  }

  if (createdContact) {
    await recordConsent(actor, contact, { status: "opted_in", source: "manual_entry" });
  }
  await recordAudit(actor, {
    action: "guest.created",
    resourceType: "guest",
    resourceId: invitation.id,
    details: `Added ${contact.name} to "${event.name}"`,
    metadata: { eventId: event.id, reusedContact: !createdContact },
  });
  return toGuestDto(invitation, contact);
}

export async function updateGuest(actor: ActorContext, eventGuestId: string, changes: UpdateGuestInput) {
  const invitation = await guestRepository.findInvitation(actor.organizationId, eventGuestId);
  if (!invitation) throw Errors.notFound("Guest");
  const contact = await guestRepository.findContact(actor.organizationId, String(invitation.guestId));
  if (!contact) throw Errors.notFound("Guest");

  const { allowedCompanions, invitedSessionIds, groupId, notes, mobile: rawMobile, ...contactChanges } = changes;

  if (rawMobile !== undefined) {
    const mobile = normalizeMobile(rawMobile, await defaultCountryCode(actor.organizationId));
    if (!mobile.valid) throw Errors.validation("Invalid mobile number", { mobile: [mobile.error] });
    if (mobile.e164 !== contact.mobile) {
      const clash = await guestRepository.findContactByMobile(actor.organizationId, mobile.e164);
      if (clash) throw Errors.conflict(`Another guest already uses mobile ${mobile.e164}`, { existingGuestName: clash.name });
      contact.mobile = mobile.e164;
      // A corrected number is presumed valid again.
      contact.mobileValid = true;
      contact.mobileInvalidReason = undefined;
    }
  }
  contact.set(Object.fromEntries(Object.entries(contactChanges).filter(([, v]) => v !== undefined)));
  await contact.save();

  await assertSessions(actor.organizationId, String(invitation.eventId), invitedSessionIds);
  await assertGroup(actor.organizationId, String(invitation.eventId), groupId);
  if (allowedCompanions !== undefined) {
    invitation.allowedCompanions = allowedCompanions;
    if (invitation.confirmedCompanions > allowedCompanions) invitation.confirmedCompanions = allowedCompanions;
  }
  const prevSessionIds = (invitation.invitedSessionIds ?? []).map(String);
  if (invitedSessionIds !== undefined) invitation.set("invitedSessionIds", invitedSessionIds);
  if (groupId !== undefined) invitation.set("groupId", groupId ?? undefined);
  if (notes !== undefined) invitation.notes = notes;
  await invitation.save();

  if (invitedSessionIds !== undefined) {
    const { added, removed } = diffFunctions(
      await eventFunctionIds(actor.organizationId, String(invitation.eventId)),
      prevSessionIds,
      invitedSessionIds.map(String)
    );
    if (added.length > 0 && invitation.invitedAt) {
      await notifyAddedFunctions({
        organizationId: actor.organizationId,
        eventId: String(invitation.eventId),
        invitation,
        addedSessionIds: added,
        actor,
      });
    }
    if (removed.length > 0) {
      await cancelRemovedFunctions({
        organizationId: actor.organizationId,
        eventId: String(invitation.eventId),
        invitation,
        removedSessionIds: removed,
        reason: "Function removed from guest invitation",
        actor,
      });
    }
  }

  // Keep denormalized copies on every invitation of this contact in sync.
  await EventGuest.updateMany(
    { organizationId: actor.organizationId, guestId: contact._id },
    { $set: { name: contact.name, mobile: contact.mobile, category: contact.category, isVip: contact.isVip } }
  );

  await recordAudit(actor, {
    action: "guest.updated",
    resourceType: "guest",
    resourceId: invitation.id,
    details: `Updated guest ${contact.name}`,
    metadata: { fields: Object.keys(changes) },
  });
  return getGuest(actor.organizationId, eventGuestId);
}

/** Returns deleted invitations to the state of a newly added guest. Others are left alone. */
export async function restoreInvitations(organizationId: string, eventGuestIds: string[]) {
  const deleted = await EventGuest.find({ organizationId, _id: { $in: eventGuestIds }, rsvpStatus: "cancelled" }).select("_id");
  if (!deleted.length) return;
  const ids = deleted.map((d) => d._id);
  await Promise.all([
    FunctionRsvp.deleteMany({ organizationId, eventGuestId: { $in: ids } }),
    Rsvp.deleteMany({ organizationId, eventGuestId: { $in: ids } }),
    EventGuest.updateMany(
      { organizationId, _id: { $in: ids } },
      {
        $set: { rsvpStatus: "no_response", reminderStatus: "none", confirmedCompanions: 0, invitationSentCount: 0, hasBeenContacted: false },
        $unset: { invitedAt: 1, lastInvitedAt: 1, firstContactedAt: 1, rsvpResponseTime: 1, lastReminderAt: 1, rsvpFollowUps: 1 },
      }
    ),
  ]);
}

/** Withdraws an invitation (keeps history; stops all communication for it). */
export async function cancelInvitation(actor: ActorContext, eventGuestId: string) {
  const invitation = await guestRepository.findInvitation(actor.organizationId, eventGuestId);
  if (!invitation) throw Errors.notFound("Guest");
  if (invitation.checkedInCount > 0) throw Errors.conflict("Guest has already checked in and cannot be removed");
  invitation.rsvpStatus = "cancelled";
  invitation.reminderStatus = "suppressed";
  invitation.set("rsvpQuestion", undefined);
  await invitation.save();
  // Free their room and seats, and drop them from each function's headcount.
  const own = { organizationId: actor.organizationId, eventGuestId: invitation._id };
  await Promise.all([
    FunctionRsvp.updateMany(own, { $set: { status: "cancelled" } }),
    HotelRoom.updateMany({ organizationId: actor.organizationId, assignedGuestIds: invitation._id }, { $pull: { assignedGuestIds: invitation._id } }),
    TransportTrip.updateMany(
      { organizationId: actor.organizationId, eventGuestIds: invitation._id, status: "scheduled" },
      { $pull: { eventGuestIds: invitation._id } }
    ),
    GuestRequirement.deleteMany(own),
  ]);
  await cancelPendingRemindersForGuests(actor.organizationId, [invitation.id], "invitation_cancelled");
  await recordAudit(actor, {
    action: "guest.invitation_cancelled",
    resourceType: "guest",
    resourceId: invitation.id,
    details: `Cancelled invitation for ${invitation.name}`,
  });
  return getGuest(actor.organizationId, eventGuestId);
}

async function eventFunctionIds(organizationId: string, eventId: string) {
  const sessions = await EventSession.find({ organizationId, eventId }).select("_id");
  return sessions.map((s) => s.id as string);
}

/** What changes for a guest between two function selections. An empty selection means every function. */
function diffFunctions(all: string[], previous: string[], next: string[]) {
  const prevSet = new Set(previous.length ? previous : all);
  const nextSet = new Set(next.length ? next : all);
  return {
    added: [...nextSet].filter((id) => !prevSet.has(id)),
    removed: [...prevSet].filter((id) => !nextSet.has(id)),
  };
}

/** Bulk-assigns (replace, add, or remove) event functions on selected guest invitations. */
export async function bulkAssignSessions(actor: ActorContext, input: BulkAssignSessionsInput & { notifyAdded?: boolean }) {
  const notifyAdded = input.notifyAdded !== false;
  await findEventOrThrow(actor.organizationId, input.eventId);
  await assertSessions(actor.organizationId, input.eventId, input.sessionIds);

  const sessionObjectIds = input.sessionIds.map(toObjectId);
  const filter = {
    organizationId: actor.organizationId,
    eventId: input.eventId,
    _id: { $in: input.eventGuestIds.map(toObjectId) },
  };

  let update: Record<string, unknown>;
  if (input.mode === "add") {
    update = { $addToSet: { invitedSessionIds: { $each: sessionObjectIds } } };
  } else if (input.mode === "remove") {
    update = { $pull: { invitedSessionIds: { $in: sessionObjectIds } } };
  } else {
    update = { $set: { invitedSessionIds: sessionObjectIds } };
  }

  const beforeGuests = await EventGuest.find(filter);
  const allFunctionIds = await eventFunctionIds(actor.organizationId, input.eventId);
  const res = await EventGuest.updateMany(filter, update);
  const targetSessionStrings = input.sessionIds.map(String);

  for (const inv of beforeGuests) {
    const prevSet = new Set((inv.invitedSessionIds ?? []).map(String));
    if (input.mode === "add") {
      const added = targetSessionStrings.filter((sid) => !prevSet.has(sid));
      if (notifyAdded && added.length > 0 && inv.invitedAt) {
        await notifyAddedFunctions({
          organizationId: actor.organizationId,
          eventId: input.eventId,
          invitation: inv,
          addedSessionIds: added,
          actor,
        });
      }
    } else if (input.mode === "remove") {
      const removed = targetSessionStrings.filter((sid) => prevSet.has(sid));
      if (removed.length > 0) {
        await cancelRemovedFunctions({
          organizationId: actor.organizationId,
          eventId: input.eventId,
          invitation: inv,
          removedSessionIds: removed,
          reason: "Function removed from guest invitation",
          actor,
        });
      }
    } else {
      const { added, removed } = diffFunctions(allFunctionIds, [...prevSet], targetSessionStrings);
      if (notifyAdded && added.length > 0 && inv.invitedAt) {
        await notifyAddedFunctions({
          organizationId: actor.organizationId,
          eventId: input.eventId,
          invitation: inv,
          addedSessionIds: added,
          actor,
        });
      }
      if (removed.length > 0) {
        await cancelRemovedFunctions({
          organizationId: actor.organizationId,
          eventId: input.eventId,
          invitation: inv,
          removedSessionIds: removed,
          reason: "Function removed from guest invitation",
          actor,
        });
      }
    }
  }
  await recordAudit(actor, {
    action: "guest.sessions_assigned",
    resourceType: "event",
    resourceId: input.eventId,
    details: `Bulk ${input.mode} ${input.sessionIds.length} session(s) on ${res.modifiedCount} guest(s)`,
    metadata: { mode: input.mode, sessionIds: input.sessionIds, requestedCount: input.eventGuestIds.length, modifiedCount: res.modifiedCount },
  });

  return { matchedCount: res.matchedCount, modifiedCount: res.modifiedCount };
}
