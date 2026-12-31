import type { ActorContext } from "../../common/utils/context";
import { systemActor } from "../../common/utils/context";
import { env } from "../../config/env";
import { logger } from "../../common/utils/logger";
import { recordAudit } from "../audit";
import { sendSessionToGuest } from "../conversations/messaging.service";
import { Message } from "../conversations/model";
import { Event } from "../events/model";
import { issueGuestAccessToken } from "../guests/guest-token";
import { EventGuestDoc, Guest } from "../guests/model";
import { communicationBlockReason } from "../guests/service";
import { cancelPendingRemindersForSession } from "../reminder-rules/service";
import { EventSession } from "../sessions/model";
import { FunctionRsvp } from "./model";

/**
 * Sends a short "schedule_update" message (never a second full invitation) when
 * new functions are assigned to an already-invited guest.
 */
export async function notifyAddedFunctions(input: {
  organizationId: string;
  eventId: string;
  invitation: EventGuestDoc;
  addedSessionIds: string[];
  actor?: ActorContext;
}) {
  if (!input.invitation.invitedAt || input.addedSessionIds.length === 0) return { sent: 0 };

  const [event, contact, sessions] = await Promise.all([
    Event.findOne({ _id: input.eventId, organizationId: input.organizationId }),
    Guest.findOne({ _id: input.invitation.guestId, organizationId: input.organizationId }),
    EventSession.find({
      organizationId: input.organizationId,
      eventId: input.eventId,
      _id: { $in: input.addedSessionIds },
      status: { $ne: "cancelled" },
    }).sort({ startTime: 1 }),
  ]);

  if (!event || event.status === "cancelled" || sessions.length === 0) return { sent: 0 };
  if (communicationBlockReason(contact)) return { sent: 0 };

  const toNotify = [];
  for (const s of sessions) {
    const key = `schedule_update:${input.invitation.id}:${s.id}`;
    const already = await Message.exists({ organizationId: input.organizationId, idempotencyKey: key });
    if (!already) toNotify.push({ session: s, key });
  }
  if (toNotify.length === 0) return { sent: 0 };

  const { token: portalToken } = await issueGuestAccessToken(input.invitation);
  const portalBase = (env.FRONTEND_URL ?? env.PUBLIC_BASE_URL ?? "").replace(/\/$/, "");
  const portalLink = portalBase ? `${portalBase}/guest/${portalToken}` : `/guest/${portalToken}`;
  const tz = event.timezone ?? "Asia/Kolkata";
  const lines = toNotify
    .map(({ session: s }) => {
      const dt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(s.startTime);
      const venue = s.venueName || event.venue?.name || "";
      return `• ${s.name} (${dt}${venue ? `, ${venue}` : ""})`;
    })
    .join("\n");

  await sendSessionToGuest({
    organizationId: input.organizationId,
    mobile: contact!.mobile,
    guestName: contact!.name,
    guestId: contact!._id,
    eventGuestId: input.invitation._id,
    eventId: event._id,
    purpose: "schedule_update",
    idempotencyKey: toNotify[0].key,
    text: `Schedule update for ${event.name}: you have been added to:\n${lines}\n\nPlease confirm your attendance here: ${portalLink}`,
  });

  await recordAudit(input.actor ?? systemActor(input.organizationId, "schedule-update"), {
    action: "rsvp.schedule_update_sent",
    resourceType: "guest",
    resourceId: input.invitation.id,
    details: `Sent schedule update to ${input.invitation.name} for ${toNotify.length} added function(s)`,
    metadata: { sessionIds: toNotify.map((x) => x.session.id) },
  });

  return { sent: toNotify.length };
}

/**
 * Marks removed or cancelled functions as "cancelled" in FunctionRsvp (preserving history),
 * stops related reminders, and notifies only guests who had answered "attending".
 */
export async function cancelRemovedFunctions(input: {
  organizationId: string;
  eventId: string;
  invitation: EventGuestDoc;
  removedSessionIds: string[];
  reason: string;
  actor?: ActorContext;
}) {
  if (input.removedSessionIds.length === 0) return;
  const now = new Date();

  const [event, contact, sessions, existingRsvps] = await Promise.all([
    Event.findOne({ _id: input.eventId, organizationId: input.organizationId }),
    Guest.findOne({ _id: input.invitation.guestId, organizationId: input.organizationId }),
    EventSession.find({ organizationId: input.organizationId, _id: { $in: input.removedSessionIds } }),
    FunctionRsvp.find({
      organizationId: input.organizationId,
      eventGuestId: input.invitation._id,
      sessionId: { $in: input.removedSessionIds },
    }),
  ]);

  const rsvpBySession = new Map(existingRsvps.map((r) => [String(r.sessionId), r]));
  const sessionById = new Map(sessions.map((s) => [s.id as string, s]));
  const attendingRemovedNames: string[] = [];

  for (const sid of input.removedSessionIds) {
    const existing = rsvpBySession.get(sid);
    const prevStatus = existing?.status ?? "pending";
    if (prevStatus === "attending") {
      const s = sessionById.get(sid);
      if (s) attendingRemovedNames.push(s.name);
    }

    await FunctionRsvp.findOneAndUpdate(
      { organizationId: input.organizationId, eventGuestId: input.invitation._id, sessionId: sid },
      {
        $set: {
          eventId: input.invitation.eventId,
          guestId: input.invitation.guestId,
          status: "cancelled",
          adultsCount: 0,
          childrenCount: 0,
          respondedAt: now,
        },
        $push: {
          history: {
            $each: [
              {
                previousStatus: prevStatus,
                newStatus: "cancelled",
                adultsCount: 0,
                childrenCount: 0,
                changedAt: now,
                source: "manual_staff_entry",
                reason: input.reason,
              },
            ],
            $slice: -25,
          },
        },
        $setOnInsert: {
          organizationId: input.organizationId,
          eventGuestId: input.invitation._id,
          sessionId: sid,
        },
      },
      { upsert: true }
    );

    await cancelPendingRemindersForSession(input.organizationId, input.eventId, sid, "session_cancelled", true);
  }

  if (attendingRemovedNames.length > 0 && event && !communicationBlockReason(contact)) {
    const key = `schedule_cancel:${input.invitation.id}:${input.removedSessionIds.join(",")}`;
    const already = await Message.exists({ organizationId: input.organizationId, idempotencyKey: key });
    if (!already) {
      await sendSessionToGuest({
        organizationId: input.organizationId,
        mobile: contact!.mobile,
        guestName: contact!.name,
        guestId: contact!._id,
        eventGuestId: input.invitation._id,
        eventId: event._id,
        purpose: "schedule_update",
        idempotencyKey: key,
        text: `Schedule update for ${event.name}: ${attendingRemovedNames.join(", ")} has been updated/cancelled for your invitation. Thank you for understanding.`,
      }).catch((err: Error) => {
        // The failed message is already recorded; the change to the invitation must still be saved.
        logger.warn({ err: err.message }, "Could not tell the guest about a removed function");
      });
    }
  }
}
