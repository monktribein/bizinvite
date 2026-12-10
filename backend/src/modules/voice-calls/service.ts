import { Errors } from "../../common/errors/app-error";
import { RESPONDED_RSVP_STATUSES } from "../../common/constants/enums";
import type { ActorContext } from "../../common/utils/context";
import { systemActor } from "../../common/utils/context";
import { toObjectId } from "../../common/utils/model";
import { isWithinQuietHours, nextLocalTime } from "../../common/utils/time";
import { enqueueJob } from "../../scheduler/jobs";
import { recordAudit } from "../audit";
import { Event } from "../events/model";
import { findEventOrThrow } from "../events/service";
import { EventGuest, Guest } from "../guests/model";
import { communicationBlockReason } from "../guests/service";
import { setRsvp } from "../rsvps/service";
import { SupportTicket, VoiceCall } from "./model";
import { defaultVoiceProvider, type VoiceCallProvider } from "./provider";

const MAX_CALL_ATTEMPTS = 2;
const CALLING_QUIET_START = "21:00";
const CALLING_QUIET_END = "09:00";

export async function queuePendingVoiceCalls(
  actor: ActorContext,
  input: {
    eventId: string;
    language?: "hi" | "en";
    eventGuestIds?: string[];
    mockOutcome?: "attending" | "declined" | "unclear" | "no_answer";
    mockHeadcount?: number;
  }
) {
  const event = await findEventOrThrow(actor.organizationId, input.eventId);
  if (event.status === "cancelled" || event.status === "completed") {
    throw Errors.conflict("Cannot queue voice calls for a cancelled or completed event");
  }

  const query: Record<string, unknown> = {
    organizationId: actor.organizationId,
    eventId: event._id,
    rsvpStatus: { $in: ["no_response", "maybe"] },
  };
  if (input.eventGuestIds?.length) {
    query._id = { $in: input.eventGuestIds.map(toObjectId) };
  }

  const invitations = await EventGuest.find(query).select("_id guestId name mobile");
  let queuedCount = 0;

  for (const inv of invitations) {
    const contact = await Guest.findOne({ _id: inv.guestId, organizationId: actor.organizationId });
    if (communicationBlockReason(contact)) continue;

    const priorCalls = await VoiceCall.countDocuments({
      organizationId: actor.organizationId,
      eventGuestId: inv._id,
    });
    if (priorCalls >= MAX_CALL_ATTEMPTS) continue;

    const attemptNumber = priorCalls + 1;
    const call = await VoiceCall.create({
      organizationId: actor.organizationId,
      eventId: event._id,
      eventGuestId: inv._id,
      guestId: inv.guestId,
      guestName: inv.name,
      mobile: inv.mobile,
      language: input.language ?? "hi",
      attemptNumber,
      status: "queued",
    });

    const job = await enqueueJob({
      type: "voice.call-dispatch",
      organizationId: actor.organizationId,
      dedupeKey: `voice-call:${String(inv._id)}:attempt:${attemptNumber}`,
      payload: {
        voiceCallId: String(call._id),
        ...(input.mockOutcome ? { mockOutcome: input.mockOutcome } : {}),
        ...(input.mockHeadcount !== undefined ? { mockHeadcount: input.mockHeadcount } : {}),
      },
    });
    if (job) queuedCount += 1;
  }

  await recordAudit(actor, {
    action: "voice.calls_queued",
    resourceType: "event",
    resourceId: input.eventId,
    details: `Queued ${queuedCount} automated confirmation call(s)`,
  });

  return { queuedCount };
}

export async function processVoiceCallJob(
  data: {
    organizationId: string;
    voiceCallId: string;
    mockOutcome?: "attending" | "declined" | "unclear" | "no_answer";
    mockHeadcount?: number;
  },
  now = new Date(),
  provider: VoiceCallProvider = defaultVoiceProvider
): Promise<{ deferredUntil?: Date; outcome?: string; skipped?: string }> {
  const call = await VoiceCall.findOne({ _id: data.voiceCallId, organizationId: data.organizationId });
  if (!call) return { skipped: "call_missing" };
  if (call.status !== "queued") return { skipped: "already_processed" };

  const [event, invitation, contact] = await Promise.all([
    Event.findOne({ _id: call.eventId, organizationId: data.organizationId }),
    EventGuest.findOne({ _id: call.eventGuestId, organizationId: data.organizationId }),
    Guest.findOne({ _id: call.guestId, organizationId: data.organizationId }),
  ]);

  if (!event || event.status === "cancelled" || event.status === "completed") {
    call.status = "cancelled";
    await call.save();
    return { skipped: "event_unavailable" };
  }
  if (!invitation || RESPONDED_RSVP_STATUSES.includes(invitation.rsvpStatus)) {
    call.status = "cancelled";
    await call.save();
    return { skipped: "already_responded" };
  }
  if (communicationBlockReason(contact)) {
    call.status = "cancelled";
    call.outcome = "opted_out";
    await call.save();
    return { skipped: "opted_out" };
  }

  const tz = event.timezone || "Asia/Kolkata";
  if (isWithinQuietHours(now, tz, CALLING_QUIET_START, CALLING_QUIET_END)) {
    return { deferredUntil: nextLocalTime(now, tz, CALLING_QUIET_END) };
  }

  call.status = "in_progress";
  call.calledAt = now;
  await call.save();

  const result = await provider.placeConfirmationCall({
    mobile: call.mobile,
    guestName: call.guestName,
    eventName: event.name,
    language: call.language,
    mockOutcome: data.mockOutcome,
    mockHeadcount: data.mockHeadcount,
  });

  call.provider = result.provider;
  call.providerCallId = result.providerCallId;
  call.outcome = result.outcome;
  call.reportedHeadcount = result.reportedHeadcount;
  call.transcript = result.transcript;
  call.completedAt = new Date();

  if (result.outcome === "attending" || result.outcome === "declined") {
    call.status = "completed";
    await call.save();
    await setRsvp(systemActor(data.organizationId, "voice-agent"), invitation.id as string, {
      status: result.outcome,
      count: result.outcome === "attending" ? Math.max(1, result.reportedHeadcount ?? 1) : 0,
      source: "phone_call",
      reason: `Automated voice call (${result.providerCallId})`,
    });
    return { outcome: result.outcome };
  }

  if (result.outcome === "unclear") {
    call.status = "escalated";
    await call.save();
    await SupportTicket.create({
      organizationId: data.organizationId,
      eventId: event._id,
      eventGuestId: invitation._id,
      guestId: contact!._id,
      guestName: invitation.name,
      mobile: invitation.mobile,
      source: "voice_escalation",
      status: "open",
      subject: `Unclear voice RSVP from ${invitation.name}`,
      transcript: result.transcript,
    });
    return { outcome: "escalated" };
  }

  call.status = "completed";
  await call.save();
  return { outcome: result.outcome };
}

export async function listVoiceCalls(organizationId: string, eventId: string) {
  await findEventOrThrow(organizationId, eventId);
  const docs = await VoiceCall.find({ organizationId, eventId }).sort({ createdAt: -1 }).limit(200);
  return docs.map((d) => d.toJSON());
}

export async function listSupportTickets(organizationId: string, eventId?: string) {
  const query: Record<string, unknown> = { organizationId };
  if (eventId) query.eventId = eventId;
  const docs = await SupportTicket.find(query).sort({ createdAt: -1 }).limit(200);
  return docs.map((d) => d.toJSON());
}

export async function resolveSupportTicket(organizationId: string, ticketId: string, resolutionNotes?: string) {
  const ticket = await SupportTicket.findOneAndUpdate(
    { _id: ticketId, organizationId },
    { $set: { status: "resolved", resolutionNotes, resolvedAt: new Date() } },
    { new: true }
  );
  if (!ticket) throw Errors.notFound("Support ticket");
  return ticket.toJSON();
}
