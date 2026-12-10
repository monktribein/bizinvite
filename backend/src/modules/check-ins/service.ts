import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { env } from "../../config/env";
import { isWhatsAppDryRun } from "../../config/whatsapp";
import { AppError, ErrorCodes, Errors } from "../../common/errors/app-error";
import type { ActorContext } from "../../common/utils/context";
import { toWhatsAppNumber } from "../../common/utils/mobile";
import { isDuplicateKeyError, toObjectId } from "../../common/utils/model";
import { gateIdFromName, searchRegex } from "../../common/utils/text";
import { recordAudit } from "../audit";
import { Membership, User } from "../users/model";
import { verifyPassword } from "../auth/password";
import { Message } from "../conversations/model";
import { phoneNumberIdFor, touchConversation } from "../conversations/messaging.service";
import { sendTemplateMessage } from "../conversations/whatsapp.client";
import { Event, EventDoc } from "../events/model";
import { GuestGroup } from "../guest-groups/model";
import { EventGuest, EventGuestDoc, Guest } from "../guests/model";
import { Pass, PassDoc } from "../passes/model";
import { validatePass } from "../passes/service";
import { EventSession, EventSessionDoc } from "../sessions/model";
import { Template } from "../templates/model";
import { CheckIn, toCheckInDto } from "./model";
import { CheckInOtp } from "./otp.model";

export type CheckInMethod = "qr" | "otp" | "pass_code" | "manual" | "group";
export type ManualOverrideReason = "qr_missing" | "no_phone_access" | "wrong_number" | "other";

const SUPERVISOR_ROLES = new Set(["PLATFORM_SUPER_ADMIN", "ORGANIZATION_OWNER", "EVENT_ADMINISTRATOR"]);
const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 3;
const OTP_MAX_SENDS_PER_HOUR = 3;

export interface CheckInResponse {
  success: boolean;
  isDuplicate: boolean;
  message: string;
  reason?: string;
  guest?: {
    id: string;
    name: string;
    mobile: string;
    isVip: boolean;
    category: string;
    city?: string;
    allowedPax: number;
    alreadyCheckedInPax: number;
    previousCheckInAt?: string;
    previousGate?: string;
    previousMethod?: string;
    previousFunction?: string;
  };
  record?: ReturnType<typeof toCheckInDto>;
}

function gateName(event: EventDoc, gateId: string): string {
  return event.checkInConfig?.activeGates?.find((g) => gateIdFromName(g) === gateId || g === gateId) ?? gateId;
}

function guestSummary(invitation: EventGuestDoc, city?: string) {
  return {
    id: invitation.id as string,
    name: invitation.name,
    mobile: invitation.mobile,
    isVip: invitation.isVip,
    category: invitation.category,
    city,
    allowedPax: 1 + invitation.allowedCompanions,
    alreadyCheckedInPax: invitation.checkedInCount,
    previousCheckInAt: invitation.checkedInAt?.toISOString(),
    previousGate: invitation.lastCheckInGate ?? undefined,
  };
}

function formatTime(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone }).format(date);
}

function hashOtp(otp: string, otpId: string): string {
  return createHmac("sha256", env.QR_SIGNING_SECRET).update(`${otpId}:${otp}`).digest("hex");
}

function constantTimeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function maskMobile(mobile: string): string {
  const clean = mobile.replace(/\s+/g, "");
  if (clean.length <= 4) return "****";
  return `${clean.slice(0, 3)}****${clean.slice(-4)}`;
}

async function resolveSession(organizationId: string, eventId: string, functionId?: string): Promise<EventSessionDoc | null> {
  if (!functionId) return null;
  const session = await EventSession.findOne({ _id: functionId, organizationId, eventId });
  if (!session) throw Errors.notFound("Function");
  return session;
}

function isInvitedToFunction(invitation: EventGuestDoc, session: EventSessionDoc | null): boolean {
  if (!session) return true;
  if (!invitation.invitedSessionIds || invitation.invitedSessionIds.length === 0) return true;
  return invitation.invitedSessionIds.some((id) => String(id) === String(session._id));
}

const MAX_CAS_RETRIES = 5;

/**
 * Unified admission path for QR, OTP, manual override, pass-code, and group check-ins.
 * Enforces invitation validity, per-function invitation & duplicate rules, and CAS concurrency safety.
 */
async function admit(
  actor: ActorContext,
  event: EventDoc,
  invitationId: string,
  input: {
    gateId: string;
    paxRequested: number;
    method: CheckInMethod;
    pass?: PassDoc | null;
    functionId?: string;
    deviceLabel?: string;
    overrideReason?: ManualOverrideReason;
    overrideDetails?: string;
    approver?: { userId: string; name: string; role: string };
    allowDuplicateOverride?: boolean;
  }
): Promise<CheckInResponse> {
  const gate = gateName(event, input.gateId);
  const tz = event.timezone ?? "Asia/Kolkata";
  const session = await resolveSession(actor.organizationId, event.id as string, input.functionId);

  for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
    const invitation = await EventGuest.findOne({ _id: invitationId, organizationId: actor.organizationId, eventId: event._id });
    if (!invitation) throw Errors.notFound("Guest");
    const contact = await Guest.findOne({ _id: invitation.guestId, organizationId: actor.organizationId }).select("city");

    const createRecord = (
      status: "admitted" | "duplicate_warning" | "rejected",
      pax: number,
      reason?: string,
      dedupeKey?: string
    ) =>
      CheckIn.create({
        organizationId: actor.organizationId,
        eventId: event._id,
        eventGuestId: invitation._id,
        guestId: invitation.guestId,
        passId: input.pass?._id,
        guestName: invitation.name,
        guestMobile: invitation.mobile,
        isVip: invitation.isVip,
        category: invitation.category,
        gateId: input.gateId,
        gateName: gate,
        deviceLabel: input.deviceLabel,
        functionId: session?._id,
        functionName: session?.name,
        method: input.method,
        paxAdmitted: pax,
        totalAllowedPax: 1 + invitation.allowedCompanions,
        status,
        reason,
        overrideReason: input.overrideReason,
        overrideDetails: input.overrideDetails,
        approverUserId: input.approver?.userId,
        approverName: input.approver?.name,
        approverRole: input.approver?.role,
        dedupeKey,
        executiveUserId: actor.userId,
        executiveName: actor.userName,
      });

    if (invitation.rsvpStatus === "cancelled") {
      const rec = await createRecord("rejected", 0, "invitation_cancelled");
      await recordAudit(actor, {
        action: "checkin.rejected",
        resourceType: "checkin",
        resourceId: invitation.id,
        details: `Refused cancelled invitation for ${invitation.name} (${input.method})`,
        metadata: { reason: "invitation_cancelled", method: input.method, gateId: input.gateId, functionId: session?.id },
      });
      return {
        success: false,
        isDuplicate: false,
        reason: "INVITATION_CANCELLED",
        message: "This invitation has been cancelled.",
        guest: guestSummary(invitation, contact?.city ?? undefined),
        record: toCheckInDto(rec),
      };
    }

    if (event.checkInConfig?.requireConfirmedRsvpForEntry && invitation.rsvpStatus !== "attending") {
      const rec = await createRecord("rejected", 0, "rsvp_not_confirmed");
      await recordAudit(actor, {
        action: "checkin.rejected",
        resourceType: "checkin",
        resourceId: invitation.id,
        details: `Refused ${invitation.name}: RSVP not confirmed (${invitation.rsvpStatus})`,
        metadata: { reason: "rsvp_not_confirmed", rsvpStatus: invitation.rsvpStatus, method: input.method, gateId: input.gateId, functionId: session?.id },
      });
      return {
        success: false,
        isDuplicate: false,
        reason: "RSVP_NOT_CONFIRMED",
        message: "Entry requires a confirmed RSVP (Attending).",
        guest: guestSummary(invitation, contact?.city ?? undefined),
        record: toCheckInDto(rec),
      };
    }

    if (!isInvitedToFunction(invitation, session)) {
      const rec = await createRecord("rejected", 0, "not_invited_to_function");
      await recordAudit(actor, {
        action: "checkin.rejected",
        resourceType: "checkin",
        resourceId: invitation.id,
        details: `Refused ${invitation.name}: not invited to ${session!.name} (${input.method})`,
        metadata: { reason: "not_invited_to_function", method: input.method, gateId: input.gateId, functionId: session!.id },
      });
      return {
        success: false,
        isDuplicate: false,
        reason: "NOT_INVITED_TO_FUNCTION",
        message: `Guest is not invited to ${session!.name}.`,
        guest: guestSummary(invitation, contact?.city ?? undefined),
        record: toCheckInDto(rec),
      };
    }

    const allowed = 1 + invitation.allowedCompanions;
    const already = invitation.checkedInCount;

    // Function-specific duplicate check: one admission per guest per function unless authorized override.
    if (session && !input.allowDuplicateOverride) {
      const prevFn = await CheckIn.findOne({
        organizationId: actor.organizationId,
        eventId: event._id,
        functionId: session._id,
        eventGuestId: invitation._id,
        status: "admitted",
      }).sort({ scannedAt: 1 });

      if (prevFn) {
        const rec = await createRecord("duplicate_warning", 0, "already_admitted");
        const when = formatTime(prevFn.scannedAt, tz);
        await recordAudit(actor, {
          action: "checkin.duplicate",
          resourceType: "checkin",
          resourceId: invitation.id,
          details: `Duplicate check-in blocked for ${invitation.name} in ${session.name} (${input.method})`,
          metadata: { method: input.method, gateId: input.gateId, functionId: session.id, previousMethod: prevFn.method },
        });
        return {
          success: false,
          isDuplicate: true,
          reason: "DUPLICATE_CHECKIN",
          message: `Already checked in for ${session.name} at ${when} (${prevFn.gateName}, via ${prevFn.method}).`,
          guest: {
            ...guestSummary(invitation, contact?.city ?? undefined),
            previousCheckInAt: prevFn.scannedAt.toISOString(),
            previousGate: prevFn.gateName,
            previousMethod: prevFn.method,
            previousFunction: session.name,
          },
          record: toCheckInDto(rec),
        };
      }
    }

    // Event-level duplicate check when no functionId is selected (existing behaviour)
    const remaining = allowed - already;
    const multipleEntries = event.checkInConfig?.allowMultipleEntries !== false;
    if (!session && !input.allowDuplicateOverride && (remaining <= 0 || (!multipleEntries && already > 0))) {
      const prev = await CheckIn.findOne({
        organizationId: actor.organizationId,
        eventId: event._id,
        eventGuestId: invitation._id,
        status: "admitted",
      }).sort({ scannedAt: -1 });
      const rec = await createRecord("duplicate_warning", 0, "already_admitted");
      const when = prev?.scannedAt ? formatTime(prev.scannedAt, tz) : invitation.checkedInAt ? formatTime(invitation.checkedInAt, tz) : "earlier";
      const prevGate = prev?.gateName ?? invitation.lastCheckInGate;
      const prevMethod = prev?.method;
      await recordAudit(actor, {
        action: "checkin.duplicate",
        resourceType: "checkin",
        resourceId: invitation.id,
        details: `Duplicate check-in blocked for ${invitation.name} (${input.method})`,
        metadata: { method: input.method, gateId: input.gateId, previousMethod: prevMethod },
      });
      return {
        success: false,
        isDuplicate: true,
        reason: "DUPLICATE_CHECKIN",
        message: `Duplicate check-in: Guest was already admitted at ${when}${prevGate ? ` at ${prevGate}` : ""}.`,
        guest: {
          ...guestSummary(invitation, contact?.city ?? undefined),
          previousCheckInAt: (prev?.scannedAt ?? invitation.checkedInAt)?.toISOString(),
          previousGate: prevGate ?? undefined,
          previousMethod: prevMethod ?? undefined,
        },
        record: toCheckInDto(rec),
      };
    }

    const pax = input.approver
      ? Math.max(1, input.paxRequested)
      : session
        ? Math.max(1, Math.min(input.paxRequested, allowed))
        : Math.max(1, Math.min(input.paxRequested, Math.max(1, remaining)));
    const newCount = Math.min(allowed, already + pax);
    const now = new Date();
    const dedupeKey = session && !input.allowDuplicateOverride ? `${event.id}:${session.id}:${invitation.id}` : undefined;

    let rec;
    try {
      rec = await createRecord("admitted", pax, undefined, dedupeKey);
    } catch (err) {
      if (session && isDuplicateKeyError(err)) {
        const prevFn = await CheckIn.findOne({
          organizationId: actor.organizationId,
          eventId: event._id,
          functionId: session._id,
          eventGuestId: invitation._id,
          status: "admitted",
        }).sort({ scannedAt: 1 });
        const warn = await createRecord("duplicate_warning", 0, "already_admitted");
        const when = prevFn ? formatTime(prevFn.scannedAt, tz) : "just now";
        return {
          success: false,
          isDuplicate: true,
          reason: "DUPLICATE_CHECKIN",
          message: `Already checked in for ${session.name} at ${when}${prevFn ? ` (${prevFn.gateName}, via ${prevFn.method})` : ""}.`,
          guest: {
            ...guestSummary(invitation, contact?.city ?? undefined),
            previousCheckInAt: prevFn?.scannedAt.toISOString(),
            previousGate: prevFn?.gateName,
            previousMethod: prevFn?.method,
            previousFunction: session.name,
          },
          record: toCheckInDto(warn),
        };
      }
      throw err;
    }

    const updated = await EventGuest.findOneAndUpdate(
      { _id: invitation._id, organizationId: actor.organizationId, ...(session ? {} : { checkedInCount: already }) },
      {
        $set: {
          checkedInCount: session ? Math.max(already, pax) : newCount,
          checkInStatus: (session ? Math.max(already, pax) : newCount) >= allowed ? "checked_in" : "partially_checked_in",
          lastCheckInGate: gate,
          ...(already === 0 ? { checkedInAt: now } : {}),
        },
      },
      { new: true }
    );
    if (!updated) {
      await CheckIn.deleteOne({ _id: rec._id, organizationId: actor.organizationId });
      continue;
    }

    const pass = input.pass ?? (await Pass.findOne({ organizationId: actor.organizationId, eventGuestId: invitation._id, isCurrent: true }));
    if (pass) {
      await Pass.updateOne(
        { _id: pass._id, organizationId: actor.organizationId, status: { $in: ["active", "used"] } },
        { $set: { status: updated.checkedInCount >= allowed ? "used" : "active" } }
      );
    }

    await recordAudit(actor, {
      action: "checkin.admitted",
      resourceType: "checkin",
      resourceId: updated.id,
      details: `Admitted ${pax} for ${updated.name} at ${gate} (${input.method}${session ? `, ${session.name}` : ""})`,
      metadata: {
        pax,
        total: updated.checkedInCount,
        allowed,
        gateId: input.gateId,
        deviceLabel: input.deviceLabel,
        functionId: session?.id,
        method: input.method,
        overrideReason: input.overrideReason,
        approverUserId: input.approver?.userId,
      },
    });

    const partial = pax < input.paxRequested;
    return {
      success: true,
      isDuplicate: false,
      message: partial
        ? `Admitted ${pax} of ${input.paxRequested} requested; allowance is ${allowed}.`
        : `Admitted ${pax} guest${pax === 1 ? "" : "s"}${session ? ` for ${session.name}` : ""}.`,
      guest: { ...guestSummary(updated, contact?.city ?? undefined), previousCheckInAt: already > 0 ? invitation.checkedInAt?.toISOString() : undefined },
      record: toCheckInDto(rec),
    };
  }
  throw Errors.conflict("Check-in is being processed at another gate; please scan again");
}

async function activeEvent(organizationId: string, eventId: string) {
  const event = await Event.findOne({ _id: eventId, organizationId });
  if (!event) throw Errors.notFound("Event");
  if (event.status === "cancelled") throw Errors.conflict("This event has been cancelled");
  return event;
}

export async function scan(
  actor: ActorContext,
  input: { qrData: string; gateId: string; paxCount: number; eventId?: string; functionId?: string; deviceLabel?: string }
): Promise<CheckInResponse> {
  const result = await validatePass(actor.organizationId, input.qrData, new Date(), input.eventId);
  const method: CheckInMethod = input.qrData.startsWith("v1.") ? "qr" : "pass_code";
  if (!result.valid) {
    if (result.pass) {
      const event = await Event.findOne({ _id: result.pass.eventId, organizationId: actor.organizationId });
      const invitation = await EventGuest.findOne({ _id: result.pass.eventGuestId, organizationId: actor.organizationId });
      if (event && invitation) {
        await CheckIn.create({
          organizationId: actor.organizationId,
          eventId: event._id,
          eventGuestId: invitation._id,
          guestId: invitation.guestId,
          passId: result.pass._id,
          guestName: invitation.name,
          guestMobile: invitation.mobile,
          gateId: input.gateId,
          gateName: gateName(event, input.gateId),
          deviceLabel: input.deviceLabel,
          method,
          totalAllowedPax: 1 + invitation.allowedCompanions,
          status: "rejected",
          reason: result.reason,
          executiveUserId: actor.userId,
          executiveName: actor.userName,
        });
        await recordAudit(actor, {
          action: "checkin.rejected",
          resourceType: "checkin",
          resourceId: invitation.id,
          details: `QR check-in refused for ${invitation.name}: ${result.reason}`,
          metadata: { reason: result.reason, method, gateId: input.gateId },
        });
        return { success: false, isDuplicate: false, reason: result.reason, message: result.message, guest: guestSummary(invitation) };
      }
    }
    await recordAudit(actor, {
      action: "checkin.rejected",
      resourceType: "checkin",
      details: `QR check-in refused: ${result.reason}`,
      metadata: { reason: result.reason, method, gateId: input.gateId },
    });
    return { success: false, isDuplicate: false, reason: result.reason, message: result.message };
  }
  const event = await activeEvent(actor.organizationId, String(result.pass.eventId));
  return admit(actor, event, String(result.pass.eventGuestId), {
    gateId: input.gateId,
    paxRequested: input.paxCount,
    method,
    pass: result.pass,
    functionId: input.functionId,
    deviceLabel: input.deviceLabel,
  });
}

export async function sendOtp(
  actor: ActorContext,
  input: { eventId: string; guestId: string; functionId?: string; deviceLabel?: string }
): Promise<{
  sent: boolean;
  fallbackToManual: boolean;
  reason?: string;
  message: string;
  otpId?: string;
  expiresAt?: string;
  maskedMobile?: string;
}> {
  const event = await activeEvent(actor.organizationId, input.eventId);
  const invitation = await EventGuest.findOne({ _id: input.guestId, organizationId: actor.organizationId, eventId: event._id });
  if (!invitation) throw Errors.notFound("Guest");
  const session = await resolveSession(actor.organizationId, event.id as string, input.functionId);

  if (invitation.rsvpStatus === "cancelled") {
    return { sent: false, fallbackToManual: false, reason: "INVITATION_CANCELLED", message: "This invitation has been cancelled." };
  }
  if (!isInvitedToFunction(invitation, session)) {
    return { sent: false, fallbackToManual: false, reason: "NOT_INVITED_TO_FUNCTION", message: `Guest is not invited to ${session!.name}.` };
  }

  const contact = await Guest.findOne({ _id: invitation.guestId, organizationId: actor.organizationId });
  if (!contact || contact.optedOut || contact.communicationSuppressed || contact.mobileValid === false) {
    await recordAudit(actor, {
      action: "checkin.otp_skipped",
      resourceType: "checkin",
      resourceId: invitation.id,
      details: `OTP skipped for ${invitation.name}: guest opted out or invalid mobile`,
      metadata: { reason: "opted_out_or_invalid_mobile", eventId: event.id, functionId: session?.id },
    });
    return {
      sent: false,
      fallbackToManual: true,
      reason: "OPTED_OUT_OR_INVALID_MOBILE",
      message: "Guest has opted out or has an invalid WhatsApp number. Proceed to Manual Entry.",
    };
  }

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentSends = await CheckInOtp.countDocuments({
    organizationId: actor.organizationId,
    eventGuestId: invitation._id,
    createdAt: { $gte: oneHourAgo },
  });
  if (recentSends >= OTP_MAX_SENDS_PER_HOUR) {
    await recordAudit(actor, {
      action: "checkin.otp_rate_limited",
      resourceType: "checkin",
      resourceId: invitation.id,
      details: `OTP resend limit reached for ${invitation.name}`,
      metadata: { eventId: event.id, functionId: session?.id, countLastHour: recentSends },
    });
    throw new AppError(ErrorCodes.RATE_LIMITED, "Maximum 3 OTP sends per guest per hour reached. Please use Manual Entry.", 429);
  }

  // Only one active OTP per guest and function.
  await CheckInOtp.updateMany(
    {
      organizationId: actor.organizationId,
      eventGuestId: invitation._id,
      functionId: session ? session._id : null,
      usedAt: { $exists: false },
      invalidatedAt: { $exists: false },
    },
    { $set: { invalidatedAt: new Date() } }
  );

  const otp = String(randomInt(100000, 1000000));
  const otpDoc = new CheckInOtp({
    organizationId: actor.organizationId,
    eventId: event._id,
    eventGuestId: invitation._id,
    functionId: session?._id,
    otpHash: "pending",
    expiresAt: new Date(Date.now() + OTP_TTL_MS),
    maxAttempts: OTP_MAX_ATTEMPTS,
    staffUserId: actor.userId,
    deviceLabel: input.deviceLabel,
  });
  otpDoc.otpHash = hashOtp(otp, otpDoc.id as string);
  await otpDoc.save();

  const authTemplate = await Template.findOne({
    organizationId: actor.organizationId,
    approvalStatus: "APPROVED",
    ...(env.CHECKIN_OTP_TEMPLATE_NAME ? { name: env.CHECKIN_OTP_TEMPLATE_NAME } : { category: "AUTHENTICATION" }),
  }).sort({ source: 1, createdAt: -1 });

  const templateName = authTemplate?.name ?? env.CHECKIN_OTP_TEMPLATE_NAME ?? "aamantra_checkin_otp";
  const languageCode = authTemplate?.language ?? "en";

  if (!authTemplate && !isWhatsAppDryRun() && env.NODE_ENV === "production") {
    await CheckInOtp.updateOne({ _id: otpDoc._id, organizationId: actor.organizationId }, { $set: { invalidatedAt: new Date() } });
    await recordAudit(actor, {
      action: "checkin.otp_failed",
      resourceType: "checkin",
      resourceId: invitation.id,
      details: `OTP send failed for ${invitation.name}: no approved AUTHENTICATION template`,
      metadata: { reason: "missing_auth_template", eventId: event.id },
    });
    return {
      sent: false,
      fallbackToManual: true,
      reason: "WHATSAPP_SEND_FAILED",
      message: "WhatsApp OTP template is not approved yet. Proceed to Manual Entry.",
    };
  }

  try {
    const phoneNumberId = await phoneNumberIdFor(actor.organizationId);
    const hasUrlButton = authTemplate?.buttons?.some((b) => b.type === "URL");
    const { waMessageId } = await sendTemplateMessage({
      phoneNumberId,
      to: toWhatsAppNumber(contact.mobile),
      templateName,
      languageCode,
      components: [
        { type: "body", parameters: [{ type: "text", text: otp }] },
        ...(hasUrlButton ? [{ type: "button" as const, sub_type: "url" as const, index: "0", parameters: [{ type: "text" as const, text: otp }] }] : []),
      ],
    });

    const sentAt = new Date();
    const conv = await touchConversation({
      organizationId: actor.organizationId,
      mobile: contact.mobile,
      guestId: contact._id,
      guestName: contact.name,
      eventId: event._id,
      direction: "outbound",
      snippet: "Gate check-in OTP sent (valid 5 min)",
      at: sentAt,
    });
    // Never store plaintext OTP in Message.body.
    await Message.create({
      organizationId: actor.organizationId,
      conversationId: conv?._id,
      direction: "outbound",
      type: "template",
      templateName,
      body: "Gate check-in verification code sent (valid for 5 minutes).",
      guestId: contact._id,
      eventGuestId: invitation._id,
      eventId: event._id,
      mobile: contact.mobile,
      phoneNumberId,
      waMessageId,
      status: "sent",
      purpose: "pass",
      sentAt,
    });
  } catch (err) {
    await CheckInOtp.updateOne({ _id: otpDoc._id, organizationId: actor.organizationId }, { $set: { invalidatedAt: new Date() } });
    await recordAudit(actor, {
      action: "checkin.otp_failed",
      resourceType: "checkin",
      resourceId: invitation.id,
      details: `OTP WhatsApp delivery failed for ${invitation.name}`,
      metadata: { reason: "whatsapp_send_failed", error: (err as Error).message.slice(0, 200), eventId: event.id },
    });
    return {
      sent: false,
      fallbackToManual: true,
      reason: "WHATSAPP_SEND_FAILED",
      message: "Could not deliver OTP on WhatsApp. Please proceed to Manual Entry.",
    };
  }

  await recordAudit(actor, {
    action: "checkin.otp_sent",
    resourceType: "checkin",
    resourceId: invitation.id,
    details: `Gate check-in OTP sent to ${invitation.name}`,
    metadata: { eventId: event.id, functionId: session?.id, deviceLabel: input.deviceLabel },
  });

  return {
    sent: true,
    fallbackToManual: false,
    message: `6-digit OTP sent to ${maskMobile(contact.mobile)}. Valid for 5 minutes.`,
    otpId: otpDoc.id as string,
    expiresAt: otpDoc.expiresAt.toISOString(),
    maskedMobile: maskMobile(contact.mobile),
  };
}

export async function verifyOtp(
  actor: ActorContext,
  input: { eventId: string; guestId: string; code: string; gateId: string; paxCount: number; functionId?: string; deviceLabel?: string }
): Promise<CheckInResponse> {
  const event = await activeEvent(actor.organizationId, input.eventId);
  const invitation = await EventGuest.findOne({ _id: input.guestId, organizationId: actor.organizationId, eventId: event._id });
  if (!invitation) throw Errors.notFound("Guest");
  const session = await resolveSession(actor.organizationId, event.id as string, input.functionId);

  const otpDoc = await CheckInOtp.findOne({
    organizationId: actor.organizationId,
    eventId: event._id,
    eventGuestId: invitation._id,
    functionId: session ? session._id : null,
    usedAt: { $exists: false },
    invalidatedAt: { $exists: false },
  }).sort({ createdAt: -1 });

  if (!otpDoc) {
    await recordAudit(actor, {
      action: "checkin.otp_failed",
      resourceType: "checkin",
      resourceId: invitation.id,
      details: `OTP verify failed for ${invitation.name}: no active OTP`,
      metadata: { reason: "otp_not_found", eventId: event.id, functionId: session?.id },
    });
    return { success: false, isDuplicate: false, reason: "OTP_NOT_FOUND", message: "No active OTP found. Send a new OTP or use Manual Entry." };
  }

  if (otpDoc.locked || otpDoc.attempts >= otpDoc.maxAttempts) {
    await recordAudit(actor, {
      action: "checkin.otp_failed",
      resourceType: "checkin",
      resourceId: invitation.id,
      details: `OTP verify failed for ${invitation.name}: locked`,
      metadata: { reason: "otp_locked", eventId: event.id, functionId: session?.id },
    });
    return { success: false, isDuplicate: false, reason: "OTP_LOCKED", message: "OTP locked after 3 wrong attempts. Send a new OTP or use Manual Entry." };
  }

  if (otpDoc.expiresAt <= new Date()) {
    await recordAudit(actor, {
      action: "checkin.otp_failed",
      resourceType: "checkin",
      resourceId: invitation.id,
      details: `OTP verify failed for ${invitation.name}: expired`,
      metadata: { reason: "otp_expired", eventId: event.id, functionId: session?.id },
    });
    return { success: false, isDuplicate: false, reason: "OTP_EXPIRED", message: "OTP has expired. Send a new OTP or use Manual Entry." };
  }

  const candidateHash = hashOtp(input.code.trim(), otpDoc.id as string);
  if (!constantTimeHexEqual(candidateHash, otpDoc.otpHash)) {
    const updated = await CheckInOtp.findOneAndUpdate(
      { _id: otpDoc._id, organizationId: actor.organizationId },
      { $inc: { attempts: 1 } },
      { new: true }
    );
    const attempts = updated?.attempts ?? otpDoc.attempts + 1;
    const nowLocked = attempts >= otpDoc.maxAttempts;
    if (nowLocked) {
      await CheckInOtp.updateOne({ _id: otpDoc._id, organizationId: actor.organizationId }, { $set: { locked: true } });
    }
    await recordAudit(actor, {
      action: "checkin.otp_failed",
      resourceType: "checkin",
      resourceId: invitation.id,
      details: `OTP verify failed for ${invitation.name}: invalid code (attempt ${attempts}/${otpDoc.maxAttempts})`,
      metadata: { reason: nowLocked ? "otp_locked" : "otp_invalid", attempts, eventId: event.id, functionId: session?.id },
    });
    return {
      success: false,
      isDuplicate: false,
      reason: nowLocked ? "OTP_LOCKED" : "OTP_INVALID",
      message: nowLocked
        ? "OTP locked after 3 failed attempts. Send a new OTP or use Manual Entry."
        : `Invalid OTP code (${otpDoc.maxAttempts - attempts} attempt${otpDoc.maxAttempts - attempts === 1 ? "" : "s"} remaining).`,
    };
  }

  const claimed = await CheckInOtp.findOneAndUpdate(
    { _id: otpDoc._id, organizationId: actor.organizationId, usedAt: { $exists: false }, locked: false },
    { $set: { usedAt: new Date() } },
    { new: true }
  );
  if (!claimed) {
    return { success: false, isDuplicate: false, reason: "OTP_ALREADY_USED", message: "This OTP has already been used. Send a new OTP or use Manual Entry." };
  }

  return admit(actor, event, invitation.id as string, {
    gateId: input.gateId,
    paxRequested: input.paxCount,
    method: "otp",
    functionId: input.functionId,
    deviceLabel: input.deviceLabel,
  });
}

async function verifySupervisor(
  organizationId: string,
  email: string,
  password: string
): Promise<{ userId: string; name: string; role: string } | null> {
  const user = await User.findOne({ email: email.trim().toLowerCase(), status: "active" }).select("+passwordHash");
  if (!user || !user.passwordHash) return null;
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return null;
  if (user.platformRole === "PLATFORM_SUPER_ADMIN") {
    return { userId: user.id as string, name: user.name, role: "PLATFORM_SUPER_ADMIN" };
  }
  const membership = await Membership.findOne({ organizationId, userId: user._id, status: "active" });
  if (!membership || !SUPERVISOR_ROLES.has(membership.role)) return null;
  return { userId: user.id as string, name: user.name, role: membership.role };
}

export async function manualCheckIn(
  actor: ActorContext,
  input: {
    guestId: string;
    gateId: string;
    paxCount: number;
    reason: ManualOverrideReason;
    reasonDetails?: string;
    functionId?: string;
    deviceLabel?: string;
    allowDuplicateOverride?: boolean;
    approverEmail?: string;
    approverPassword?: string;
  }
): Promise<CheckInResponse> {
  const invitation = await EventGuest.findOne({ _id: input.guestId, organizationId: actor.organizationId });
  if (!invitation) throw Errors.notFound("Guest");
  const event = await activeEvent(actor.organizationId, String(invitation.eventId));

  const approvalEnabled = event.checkInConfig?.manualApprovalEnabled !== false;
  const threshold = event.checkInConfig?.manualApprovalPartyThreshold ?? 4;
  const allowed = 1 + invitation.allowedCompanions;
  const needsApproval =
    (approvalEnabled && input.paxCount > threshold) ||
    input.paxCount > allowed ||
    Boolean(input.allowDuplicateOverride);

  let approver: { userId: string; name: string; role: string } | undefined;
  if (needsApproval) {
    await recordAudit(actor, {
      action: "checkin.override_requested",
      resourceType: "checkin",
      resourceId: invitation.id,
      details: `Supervisor approval requested for manual override of ${invitation.name} (${input.paxCount} pax)`,
      metadata: { reason: input.reason, paxCount: input.paxCount, threshold, allowDuplicateOverride: Boolean(input.allowDuplicateOverride) },
    });

    if (!input.approverEmail || !input.approverPassword) {
      await recordAudit(actor, {
        action: "checkin.override_rejected",
        resourceType: "checkin",
        resourceId: invitation.id,
        details: `Manual override rejected for ${invitation.name}: missing supervisor credentials`,
        metadata: { reason: "missing_approver_credentials" },
      });
      throw Errors.forbidden(
        `Supervisor approval (Event Administrator or Organization Owner) is required for manual check-in above ${threshold} guests.`
      );
    }

    const verified = await verifySupervisor(actor.organizationId, input.approverEmail, input.approverPassword);
    if (!verified) {
      await recordAudit(actor, {
        action: "checkin.override_rejected",
        resourceType: "checkin",
        resourceId: invitation.id,
        details: `Manual override rejected for ${invitation.name}: invalid or unauthorized supervisor`,
        metadata: { reason: "unauthorized_approver" },
      });
      throw Errors.forbidden("Invalid supervisor credentials or role lacks override approval authority.");
    }
    approver = verified;
    await recordAudit(actor, {
      action: "checkin.override_approved",
      resourceType: "checkin",
      resourceId: invitation.id,
      details: `Manual override approved by ${approver.name} (${approver.role}) for ${invitation.name}`,
      metadata: { approverUserId: approver.userId, approverRole: approver.role, paxCount: input.paxCount },
    });
  }

  return admit(actor, event, invitation.id as string, {
    gateId: input.gateId,
    paxRequested: input.paxCount,
    method: "manual",
    functionId: input.functionId,
    deviceLabel: input.deviceLabel,
    overrideReason: input.reason,
    overrideDetails: input.reasonDetails,
    approver,
    allowDuplicateOverride: input.allowDuplicateOverride,
  });
}

/** Admits every remaining seat for each member of a family/group. */
export async function groupCheckIn(actor: ActorContext, input: { groupId: string; gateId: string; functionId?: string; deviceLabel?: string }) {
  const group = await GuestGroup.findOne({ _id: input.groupId, organizationId: actor.organizationId });
  if (!group) throw Errors.notFound("Guest group");
  const event = await activeEvent(actor.organizationId, String(group.eventId));
  const members = await EventGuest.find({ organizationId: actor.organizationId, groupId: group._id, rsvpStatus: { $ne: "cancelled" } });
  const results: CheckInResponse[] = [];
  for (const m of members) {
    const remaining = 1 + m.allowedCompanions - m.checkedInCount;
    results.push(
      await admit(actor, event, m.id as string, {
        gateId: input.gateId,
        paxRequested: Math.max(1, remaining),
        method: "group",
        functionId: input.functionId,
        deviceLabel: input.deviceLabel,
      })
    );
  }
  const admittedPax = results.reduce((sum, r) => sum + (r.success ? (r.record?.paxAdmitted ?? 0) : 0), 0);
  return {
    success: results.some((r) => r.success),
    groupName: group.name,
    admittedPax,
    message: `Admitted ${admittedPax} guest(s) from ${group.name}.`,
    results,
  };
}

/** Mobile / name lookup at the gate (includes identity hints). */
export async function lookup(organizationId: string, input: { eventId: string; q: string }) {
  const digits = input.q.replace(/\D/g, "");
  const invitations = await EventGuest.find({
    organizationId,
    eventId: input.eventId,
    rsvpStatus: { $ne: "cancelled" },
    $or: [{ name: searchRegex(input.q) }, ...(digits.length >= 4 ? [{ mobile: searchRegex(digits) }] : [])],
  })
    .sort({ name: 1 })
    .limit(20);
  const contactIds = invitations.map((i) => i.guestId);
  const contacts = contactIds.length
    ? await Guest.find({ organizationId, _id: { $in: contactIds } }).select("city optedOut communicationSuppressed mobileValid")
    : [];
  const contactById = new Map(contacts.map((c) => [String(c._id), c]));
  return invitations.map((i) => {
    const c = contactById.get(String(i.guestId));
    return {
      ...guestSummary(i, c?.city ?? undefined),
      rsvpStatus: i.rsvpStatus,
      checkInStatus: i.checkInStatus,
      invitedSessionIds: (i.invitedSessionIds ?? []).map(String),
      optedOut: c?.optedOut ?? false,
      communicationSuppressed: c?.communicationSuppressed ?? false,
      mobileValid: c?.mobileValid ?? true,
      groupId: i.groupId ? String(i.groupId) : undefined,
    };
  });
}

/** Live gate counters + method/function/gate/staff breakdowns + manual overrides. */
export async function liveSummary(organizationId: string, eventId?: string) {
  const org = toObjectId(organizationId);
  const match: Record<string, unknown> = { organizationId: org };
  if (eventId) match.eventId = toObjectId(eventId);

  const [totals] = await EventGuest.aggregate<{ expected: number; checkedIn: number }>([
    { $match: { ...match, rsvpStatus: { $ne: "cancelled" } } },
    {
      $group: {
        _id: null,
        expected: { $sum: { $cond: [{ $eq: ["$rsvpStatus", "attending"] }, { $add: [1, "$confirmedCompanions"] }, 0] } },
        checkedIn: { $sum: "$checkedInCount" },
      },
    },
  ]);

  const [recent, gates, methods, functions, staff, overrides] = await Promise.all([
    CheckIn.find({ organizationId, ...(eventId ? { eventId } : {}) })
      .sort({ scannedAt: -1 })
      .limit(15),
    CheckIn.aggregate<{ _id: { id: string; name: string }; count: number }>([
      { $match: { ...match, status: "admitted" } },
      { $group: { _id: { id: "$gateId", name: "$gateName" }, count: { $sum: "$paxAdmitted" } } },
      { $sort: { count: -1 } },
    ]),
    CheckIn.aggregate<{ _id: string; pax: number; count: number }>([
      { $match: { ...match, status: "admitted" } },
      { $group: { _id: "$method", pax: { $sum: "$paxAdmitted" }, count: { $sum: 1 } } },
    ]),
    CheckIn.aggregate<{ _id: { id: unknown; name: string | null }; pax: number; count: number }>([
      { $match: { ...match, status: "admitted", functionId: { $exists: true } } },
      { $group: { _id: { id: "$functionId", name: "$functionName" }, pax: { $sum: "$paxAdmitted" }, count: { $sum: 1 } } },
      { $sort: { pax: -1 } },
    ]),
    CheckIn.aggregate<{ _id: { id: unknown; name: string | null }; pax: number; count: number }>([
      { $match: { ...match, status: "admitted" } },
      { $group: { _id: { id: "$executiveUserId", name: "$executiveName" }, pax: { $sum: "$paxAdmitted" }, count: { $sum: 1 } } },
      { $sort: { pax: -1 } },
    ]),
    CheckIn.find({ organizationId, ...(eventId ? { eventId } : {}), method: "manual", status: "admitted" })
      .sort({ scannedAt: -1 })
      .limit(50),
  ]);

  const expected = totals?.expected ?? 0;
  const checkedIn = totals?.checkedIn ?? 0;
  return {
    totalExpectedPax: expected,
    checkedInPax: checkedIn,
    pendingPax: Math.max(0, expected - checkedIn),
    recentScans: recent.map(toCheckInDto),
    gateBreakdown: gates.map((g) => ({ gateId: g._id.id, gateName: g._id.name, count: g.count })),
    methodBreakdown: methods.map((m) => ({ method: m._id, pax: m.pax, count: m.count })),
    functionBreakdown: functions.map((f) => ({ functionId: String(f._id.id), functionName: f._id.name ?? "Event", pax: f.pax, count: f.count })),
    staffBreakdown: staff.map((s) => ({ staffUserId: s._id.id ? String(s._id.id) : "", staffName: s._id.name ?? "Staff", pax: s.pax, count: s.count })),
    manualOverrides: overrides.map(toCheckInDto),
  };
}
