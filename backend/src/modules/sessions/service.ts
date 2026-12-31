import type { z } from "zod";
import { Errors } from "../../common/errors/app-error";
import { assertFunctionCapacity } from "../billing/entitlements.service";
import type { ActorContext } from "../../common/utils/context";
import { recordAudit } from "../audit";
import { Event } from "../events/model";
import { resolveCampaignMedia, saveCampaignMedia } from "../campaigns/media";
import { renderFunctionCard } from "../invitations/function-card";
import { cancelPendingRemindersForSession } from "../reminder-rules/service";
import { EventGuest } from "../guests/model";
import { FunctionRsvp } from "../rsvps/model";
import { cancelRemovedFunctions } from "../rsvps/schedule-updates.service";
import { EventSession, toSessionDto } from "./model";
import type { createSessionSchema, updateSessionSchema } from "./schema";

async function assertEvent(organizationId: string, eventId: string) {
  const event = await Event.findOne({ _id: eventId, organizationId });
  if (!event) throw Errors.notFound("Event");
  return event;
}

export async function listSessions(organizationId: string, eventId: string) {
  await assertEvent(organizationId, eventId);
  const sessions = await EventSession.find({ organizationId, eventId }).sort({ startTime: 1 });
  return sessions.map(toSessionDto);
}

export async function createSession(actor: ActorContext, input: z.infer<typeof createSessionSchema>) {
  await assertFunctionCapacity(actor.organizationId, input.eventId);
  await assertEvent(actor.organizationId, input.eventId);
  const session = await EventSession.create({ ...input, organizationId: actor.organizationId });
  await recordAudit(actor, {
    action: "session.created",
    resourceType: "event",
    resourceId: input.eventId,
    details: `Added session "${session.name}"`,
  });
  return toSessionDto(session);
}

export async function updateSession(actor: ActorContext, sessionId: string, changes: z.infer<typeof updateSessionSchema>) {
  const session = await EventSession.findOne({ _id: sessionId, organizationId: actor.organizationId });
  if (!session) throw Errors.notFound("Session");
  const prevStart = session.startTime.getTime();
  const prevStatus = session.status;
  session.set(changes);
  if (session.endTime < session.startTime) {
    throw Errors.validation("endTime must be after startTime", { endTime: ["endTime must be after startTime"] });
  }
  await session.save();

  if (changes.status === "cancelled" && prevStatus !== "cancelled") {
    await cancelPendingRemindersForSession(actor.organizationId, String(session.eventId), session.id, "session_cancelled", true);
    const affectedGuests = await EventGuest.find({
      organizationId: actor.organizationId,
      eventId: session.eventId,
      rsvpStatus: { $ne: "cancelled" },
      $or: [{ invitedSessionIds: session._id }, { invitedSessionIds: { $size: 0 } }],
    });
    for (const inv of affectedGuests) {
      await cancelRemovedFunctions({
        organizationId: actor.organizationId,
        eventId: String(session.eventId),
        invitation: inv,
        removedSessionIds: [session.id as string],
        reason: `Function "${session.name}" cancelled`,
        actor,
      });
    }
  } else if (changes.startTime && session.startTime.getTime() !== prevStart) {
    await cancelPendingRemindersForSession(actor.organizationId, String(session.eventId), session.id, "session_rescheduled", false);
  }

  await recordAudit(actor, {
    action: "session.updated",
    resourceType: "event",
    resourceId: String(session.eventId),
    details: `Updated session "${session.name}"`,
    metadata: { sessionId, fields: Object.keys(changes) },
  });
  return toSessionDto(session);
}

export async function deleteSession(actor: ActorContext, sessionId: string) {
  const existing = await EventSession.findOne({ _id: sessionId, organizationId: actor.organizationId });
  if (!existing) throw Errors.notFound("Session");
  // An empty invitedSessionIds means "all functions", so deleting a function that guests were
  // picked for could widen their invitation. Cancelling keeps the assignment intact.
  const [assigned, replied] = await Promise.all([
    EventGuest.countDocuments({ organizationId: actor.organizationId, eventId: existing.eventId, invitedSessionIds: existing._id }),
    FunctionRsvp.countDocuments({ organizationId: actor.organizationId, eventId: existing.eventId, sessionId: existing._id }),
  ]);
  if (assigned > 0 || replied > 0) {
    throw Errors.conflict(`Guests are already invited to "${existing.name}". Cancel the function instead of deleting it.`);
  }
  const session = await EventSession.findOneAndDelete({ _id: sessionId, organizationId: actor.organizationId });
  if (!session) throw Errors.notFound("Session");
  await recordAudit(actor, {
    action: "session.deleted",
    resourceType: "event",
    resourceId: String(session.eventId),
    details: `Removed session "${session.name}"`,
  });
}

async function findSession(organizationId: string, sessionId: string) {
  const session = await EventSession.findOne({ _id: sessionId, organizationId });
  if (!session) throw Errors.notFound("Session");
  return session;
}

export async function setSessionCard(
  actor: ActorContext,
  sessionId: string,
  file: { buffer: Buffer; mimetype: string; originalname: string; size: number }
) {
  const session = await findSession(actor.organizationId, sessionId);
  if (!file.mimetype.startsWith("image/")) throw Errors.validation("The card must be a JPEG or PNG image", { file: ["Choose an image"] });
  const saved = await saveCampaignMedia(actor, file);
  const media = await resolveCampaignMedia(actor.organizationId, saved.id);
  session.cardMediaId = media.fileId;
  await session.save();
  await recordAudit(actor, {
    action: "session.card_uploaded",
    resourceType: "event",
    resourceId: String(session.eventId),
    details: `Uploaded an invitation card for "${session.name}"`,
  });
  return toSessionDto(session);
}

export async function removeSessionCard(actor: ActorContext, sessionId: string) {
  const session = await findSession(actor.organizationId, sessionId);
  session.set("cardMediaId", undefined);
  await session.save();
  return toSessionDto(session);
}

export async function getSessionCard(organizationId: string, sessionId: string) {
  const session = await findSession(organizationId, sessionId);
  const event = await assertEvent(organizationId, String(session.eventId));
  return renderFunctionCard({ event, session });
}
