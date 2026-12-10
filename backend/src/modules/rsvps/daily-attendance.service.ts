import { Errors } from "../../common/errors/app-error";
import type { GuestAuthContext } from "../../common/types/express";
import { CROSS_TENANT } from "../../common/utils/model";
import { localDateKey, localHourMinute } from "../../common/utils/time";
import { env } from "../../config/env";
import { enqueueJob } from "../../scheduler/jobs";
import { sendSessionToGuest } from "../conversations/messaging.service";
import { Event } from "../events/model";
import { issueGuestAccessToken } from "../guests/guest-token";
import { EventGuest, Guest } from "../guests/model";
import { communicationBlockReason } from "../guests/service";
import { EventSession } from "../sessions/model";
import { FunctionRsvp } from "./model";

const MORNING_HOUR_MIN = "08:00";

/**
 * Plans morning-of-function daily attendance checks for functions occurring today
 * in each function/event's configured time zone (at or after 08:00 local time).
 * Idempotent via `daily-check:<sessionId>:<eventGuestId>` dedupeKey.
 */
export async function planMorningAttendanceChecks(now = new Date()) {
  const events = await Event.find({ status: { $in: ["upcoming", "active"] } })
    .select("_id organizationId name timezone status")
    .setOptions(CROSS_TENANT);
  if (events.length === 0) return { planned: 0 };

  const eventMap = new Map(events.map((e) => [String(e._id), e]));
  const sessions = await EventSession.find({
    eventId: { $in: events.map((e) => e._id) },
    status: "scheduled",
    endTime: { $gt: now },
  }).setOptions(CROSS_TENANT);

  let planned = 0;

  for (const session of sessions) {
    const event = eventMap.get(String(session.eventId));
    if (!event) continue;

    const tz = session.timezone || event.timezone || "Asia/Kolkata";
    if (localDateKey(now, tz) !== localDateKey(session.startTime, tz)) continue;
    if (localHourMinute(now, tz) < MORNING_HOUR_MIN) continue;

    const invitations = await EventGuest.find({
      organizationId: session.organizationId,
      eventId: session.eventId,
      rsvpStatus: { $ne: "cancelled" },
      $or: [{ invitedSessionIds: session._id }, { invitedSessionIds: { $size: 0 } }],
    }).select("_id guestId");

    if (invitations.length === 0) continue;

    const declinedRsvps = await FunctionRsvp.find({
      organizationId: session.organizationId,
      sessionId: session._id,
      status: "declined",
    }).select("eventGuestId");
    const declinedSet = new Set(declinedRsvps.map((r) => String(r.eventGuestId)));

    for (const inv of invitations) {
      if (declinedSet.has(String(inv._id))) continue;
      const job = await enqueueJob({
        type: "daily.attendance-send",
        organizationId: session.organizationId,
        runAt: now,
        dedupeKey: `daily-check:${String(session._id)}:${String(inv._id)}`,
        payload: {
          eventId: String(session.eventId),
          sessionId: String(session._id),
          eventGuestId: String(inv._id),
        },
      });
      if (job) planned += 1;
    }
  }

  return { planned };
}

/**
 * Sends a morning-of-function WhatsApp check ("Are you attending today?").
 * Leaves FunctionRsvp.dailyAttendanceStatus as "pending" until the guest replies.
 */
export async function sendMorningAttendanceCheck(data: {
  organizationId: string;
  eventId: string;
  sessionId: string;
  eventGuestId: string;
  jobId?: string;
}) {
  const [event, session, invitation] = await Promise.all([
    Event.findOne({ _id: data.eventId, organizationId: data.organizationId }),
    EventSession.findOne({ _id: data.sessionId, eventId: data.eventId, organizationId: data.organizationId }),
    EventGuest.findOne({ _id: data.eventGuestId, eventId: data.eventId, organizationId: data.organizationId }),
  ]);

  if (!event || event.status === "cancelled" || event.status === "completed") return { skipped: "event_unavailable" };
  if (!session || session.status !== "scheduled") return { skipped: "session_unavailable" };
  if (!invitation || invitation.rsvpStatus === "cancelled") return { skipped: "invitation_unavailable" };

  const contact = await Guest.findOne({ _id: invitation.guestId, organizationId: data.organizationId });
  const block = communicationBlockReason(contact);
  if (block) return { skipped: block };

  const fnRsvp = await FunctionRsvp.findOne({
    organizationId: data.organizationId,
    eventGuestId: invitation._id,
    sessionId: session._id,
  });
  if (fnRsvp?.status === "declined") return { skipped: "function_declined" };
  if (fnRsvp?.dailyAttendanceStatus && fnRsvp.dailyAttendanceStatus !== "pending") {
    return { skipped: "already_confirmed_today" };
  }

  const baseUrl = (env.FRONTEND_URL || env.PUBLIC_BASE_URL || "https://event.tirvona.com").replace(/\/$/, "");
  const { token } = await issueGuestAccessToken(invitation);
  const link = `${baseUrl}/guest/${token}`;
  const venue = session.venueName || event.venue?.name || "";
  const mapLine = session.googleMapsUrl || event.venue?.googleMapsUrl ? `\nLocation: ${session.googleMapsUrl || event.venue?.googleMapsUrl}` : "";

  await sendSessionToGuest({
    organizationId: data.organizationId,
    mobile: contact!.mobile,
    guestName: contact!.name,
    guestId: contact!._id,
    eventGuestId: invitation._id,
    eventId: event._id,
    scheduledJobId: data.jobId,
    purpose: "reply",
    text: `Namaste ${invitation.name}, are you attending ${session.name} today${venue ? ` at ${venue}` : ""}?${mapLine}\n\nConfirm here: ${link}`,
  });

  // Ensure a pending FunctionRsvp record exists without assuming "attending".
  await FunctionRsvp.updateOne(
    { organizationId: data.organizationId, eventGuestId: invitation._id, sessionId: session._id },
    {
      $setOnInsert: {
        organizationId: data.organizationId,
        eventId: event._id,
        eventGuestId: invitation._id,
        guestId: invitation.guestId,
        sessionId: session._id,
        status: "pending",
        dailyAttendanceStatus: "pending",
      },
    },
    { upsert: true }
  );

  return { sent: true };
}

/** Records a guest's same-day attendance reply ("attending" or "declined"). */
export async function recordDailyAttendanceReply(
  auth: GuestAuthContext,
  sessionId: string,
  status: "attending" | "declined"
) {
  const session = await EventSession.findOne({
    _id: sessionId,
    eventId: auth.eventId,
    organizationId: auth.organizationId,
    status: "scheduled",
  });
  if (!session) throw Errors.notFound("Function");

  const now = new Date();
  const doc = await FunctionRsvp.findOneAndUpdate(
    { organizationId: auth.organizationId, eventGuestId: auth.eventGuestId, sessionId: session._id },
    {
      $set: {
        eventId: auth.eventId,
        guestId: auth.guestId,
        dailyAttendanceStatus: status,
        dailyConfirmedAt: now,
      },
      $setOnInsert: {
        organizationId: auth.organizationId,
        eventGuestId: auth.eventGuestId,
        sessionId: session._id,
        status: status === "attending" ? "attending" : "declined",
        source: "guest_portal",
      },
    },
    { upsert: true, new: true }
  );

  return doc.toJSON();
}
