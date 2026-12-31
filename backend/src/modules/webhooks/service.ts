import { systemActor } from "../../common/utils/context";
import { hmacSha256, safeEqual } from "../../common/utils/crypto";
import { logger } from "../../common/utils/logger";
import { CROSS_TENANT, isDuplicateKeyError } from "../../common/utils/model";
import { fromWhatsAppNumber } from "../../common/utils/mobile";
import { env } from "../../config/env";
import { whatsappConfig } from "../../config/whatsapp";
import { enqueueJob } from "../../scheduler/jobs";
import { ScheduledJob } from "../../scheduler/model";
import { recordAudit } from "../audit";
import { CampaignRecipient } from "../campaigns/model";
import { sendSessionToGuest, touchConversation } from "../conversations/messaging.service";
import { Message, MessageDoc } from "../conversations/model";
import { Event } from "../events/model";
import { applyPermanentSendFailure, optInContact, optOutContact } from "../guests/consent.service";
import { issueGuestAccessToken, verifyFlowToken } from "../guests/guest-token";
import { EventGuest, Guest } from "../guests/model";
import { Organization } from "../organizations/model";
import { Pass } from "../passes/model";
import { saveFunctionRsvpSelection } from "../rsvps/function-rsvp.service";
import { applyPaxRange, applyQuestionReply, applyStayForm, STAY_CHOICES, tappedPaxRange, upcomingFunctions } from "../rsvps/questions";
import { setRsvp } from "../rsvps/service";
import { EventSession } from "../sessions/model";
import { isChooseDetailsLabel, parseQuickReplyPayload } from "../templates/variables";
import { WebhookEvent } from "./model";
import { handleGuestAssistantMessage } from "../voice-calls/assistant.service";
import { InboundMessage, inboundMessageSchema, StatusUpdate, statusUpdateSchema, webhookBodySchema } from "./schema";

/** Verifies Meta's X-Hub-Signature-256 header (HMAC-SHA256 of the raw body with the app secret). */
export function verifySignature(rawBody: Buffer | undefined, header: string | undefined, appSecret = whatsappConfig.appSecret): boolean {
  if (!appSecret || !rawBody || !header?.startsWith("sha256=")) return false;
  return safeEqual(header.slice(7), hmacSha256(appSecret, rawBody));
}

/**
 * Stores each message/status in the payload once and returns the ids of newly stored
 * events. Redelivered items hit the unique dedupeKey and are skipped.
 */
export async function ingestWebhook(body: unknown): Promise<string[]> {
  const parsed = webhookBodySchema.safeParse(body);
  if (!parsed.success || parsed.data.object !== "whatsapp_business_account") {
    logger.warn("Ignoring webhook with unexpected shape");
    return [];
  }
  const created: string[] = [];
  const store = async (kind: "message" | "status", dedupeKey: string, waMessageId: string, phoneNumberId: string | undefined, payload: unknown) => {
    try {
      const doc = await WebhookEvent.create({ kind, dedupeKey, waMessageId, phoneNumberId, payload });
      created.push(doc.id as string);
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
    }
  };

  for (const entry of parsed.data.entry) {
    for (const change of entry.changes) {
      if (change.field !== "messages") continue;
      const phoneNumberId = change.value.metadata?.phone_number_id;
      for (const raw of change.value.messages ?? []) {
        const msg = inboundMessageSchema.safeParse(raw);
        if (msg.success) await store("message", `msg:${msg.data.id}`, msg.data.id, phoneNumberId, msg.data);
      }
      for (const raw of change.value.statuses ?? []) {
        const st = statusUpdateSchema.safeParse(raw);
        if (st.success) await store("status", `status:${st.data.id}:${st.data.status}`, st.data.id, phoneNumberId, st.data);
      }
    }
  }
  return created;
}

/** One whatsapp.process-webhook job per stored event (no organization yet: it is resolved while processing). */
export async function enqueueWebhookEvents(ids: string[]) {
  for (const id of ids) {
    await enqueueJob({ type: "whatsapp.process-webhook", payload: { webhookEventId: id }, dedupeKey: `webhook:${id}`, maxAttempts: 5 });
  }
}

const STATUS_ORDER = ["queued", "pending", "sent", "delivered", "read"];

/** Statuses a record may be in for an update to `next` to apply (never move backwards). */
function statusesBefore(next: "sent" | "delivered" | "read" | "failed"): string[] {
  if (next === "failed") return ["queued", "pending", "sent"];
  return STATUS_ORDER.slice(0, STATUS_ORDER.indexOf(next));
}

async function applyStatus(update: StatusUpdate): Promise<string> {
  const message = await Message.findOne({ waMessageId: update.id }).setOptions(CROSS_TENANT);
  if (!message) return "unknown_message";
  if (update.status === "deleted" || update.status === "warning") return "ignored_status";
  const organizationId = String(message.organizationId);
  const next = update.status;
  const at = update.timestamp ? new Date(Number(update.timestamp) * 1000) : new Date();
  const timeField = { sent: "sentAt", delivered: "deliveredAt", read: "readAt", failed: "failedAt" }[next];
  const error = update.errors?.[0];

  await Message.updateOne(
    { _id: message._id, organizationId, status: { $in: statusesBefore(next) } },
    { $set: { status: next, [timeField]: at, ...(error ? { errorCode: error.code, errorMessage: error.message ?? error.title } : {}) } }
  );

  if (message.campaignRecipientId) {
    await CampaignRecipient.updateOne(
      { _id: message.campaignRecipientId, organizationId, status: { $in: statusesBefore(next) } },
      { $set: { status: next, [timeField]: at, ...(error ? { errorCode: error.code, errorMessage: (error.message ?? error.title)?.slice(0, 500) } : {}) } }
    );
  }
  if (message.passId) {
    await Pass.updateOne({ _id: message.passId, organizationId }, { $set: { deliveryStatus: next === "read" ? "delivered" : next } });
  }

  if (next === "failed") {
    if (message.scheduledJobId) {
      await ScheduledJob.updateOne(
        { _id: message.scheduledJobId, organizationId, status: "completed" },
        { $set: { status: "failed", lastError: error?.message ?? "Delivery failed" } }
      );
      if (message.eventGuestId) await EventGuest.updateOne({ _id: message.eventGuestId, organizationId }, { $set: { reminderStatus: "failed" } });
    }
    if (error?.code !== undefined && message.guestId) {
      const contact = await Guest.findOne({ _id: message.guestId, organizationId });
      if (contact) await applyPermanentSendFailure(systemActor(organizationId, "whatsapp-webhook"), contact, error.code);
    }
  }
  return `status_${next}`;
}

/** Works out which organization an inbound message belongs to. */
async function resolveInboundOrganization(msg: InboundMessage, phoneNumberId?: string): Promise<{ organizationId: string; replyTo?: MessageDoc } | null> {
  if (msg.context?.id) {
    const replyTo = await Message.findOne({ waMessageId: msg.context.id }).setOptions(CROSS_TENANT);
    if (replyTo) return { organizationId: String(replyTo.organizationId), replyTo };
  }
  if (phoneNumberId) {
    const orgs = await Organization.find({ "whatsApp.phoneNumberId": phoneNumberId }).select("_id").limit(2);
    if (orgs.length === 1) return { organizationId: orgs[0].id as string };
  }
  // Shared platform number: attribute to the organization that last messaged this guest.
  const mobile = fromWhatsAppNumber(msg.from);
  const last = await Message.findOne({ mobile, direction: "outbound" }).setOptions(CROSS_TENANT).sort({ createdAt: -1 });
  return last ? { organizationId: String(last.organizationId) } : null;
}

const OPT_OUT_WORDS = new Set(["stop", "unsubscribe", "opt out", "optout", "stop all"]);
const OPT_IN_WORDS = new Set(["start", "subscribe", "unstop"]);
const RSVP_YES_WORDS = new Set([
  "yes, i will attend",
  "yes",
  "i will join",
  "yes i will join",
  "yes, i will join",
  "yes i will attend",
  "i will attend",
  "attending",
  "accept",
  "accepted",
  "confirm",
  "confirmed",
  "coming",
  "haan",
  "ha",
]);
const RSVP_NO_WORDS = new Set([
  "sorry, can't make it",
  "sorry, cannot make it",
  "no",
  "decline",
  "declined",
  "not attending",
  "can't make it",
  "cannot make it",
  "unable to attend",
  "nahi",
  "no, i can't",
  "no, i can't join",
  "sorry, i can't join",
]);
const RSVP_MAYBE_WORDS = new Set(["maybe", "may be", "not sure", "tentative"]);

function inferRsvpAction(buttonPayload: string | undefined, text: string): "ACTION_RSVP_YES" | "ACTION_RSVP_NO" | "ACTION_RSVP_MAYBE" | undefined {
  for (const raw of [buttonPayload, text]) {
    const clean = (raw ?? "").trim().toLowerCase();
    if (!clean) continue;
    if (RSVP_YES_WORDS.has(clean) || (raw === buttonPayload && isChooseDetailsLabel(clean))) return "ACTION_RSVP_YES";
    if (RSVP_NO_WORDS.has(clean)) return "ACTION_RSVP_NO";
    if (RSVP_MAYBE_WORDS.has(clean)) return "ACTION_RSVP_MAYBE";
  }
  return undefined;
}

async function applyInbound(msg: InboundMessage, phoneNumberId?: string): Promise<{ outcome: string; organizationId?: string }> {
  const resolved = await resolveInboundOrganization(msg, phoneNumberId);
  if (!resolved) return { outcome: "unknown_sender" };
  const { organizationId, replyTo } = resolved;
  const mobile = fromWhatsAppNumber(msg.from);
  const contact = await Guest.findOne({ organizationId, mobile });
  const actor = systemActor(organizationId, "whatsapp-webhook");

  const buttonPayload = msg.button?.payload ?? msg.interactive?.button_reply?.id ?? msg.interactive?.list_reply?.id;
  const text =
    msg.text?.body ??
    msg.button?.text ??
    msg.interactive?.button_reply?.title ??
    msg.interactive?.list_reply?.title ??
    msg.interactive?.nfm_reply?.body ??
    "";

  // Record the inbound message (unique waMessageId keeps this idempotent as well).
  const conversation = await touchConversation({
    organizationId,
    mobile,
    guestId: contact?._id,
    guestName: contact?.name,
    eventId: replyTo?.eventId ?? undefined,
    direction: "inbound",
    snippet: text || `[${msg.type}]`,
    at: new Date(),
  });
  try {
    await Message.create({
      organizationId,
      conversationId: conversation?._id,
      direction: "inbound",
      type: msg.type,
      body: text.slice(0, 4096),
      guestId: contact?._id,
      eventGuestId: replyTo?.eventGuestId,
      eventId: replyTo?.eventId,
      mobile,
      phoneNumberId,
      waMessageId: msg.id,
      status: "received",
      purpose: "inbound",
      receivedAt: msg.timestamp ? new Date(Number(msg.timestamp) * 1000) : new Date(),
    });
  } catch (err) {
    if (!isDuplicateKeyError(err)) throw err;
  }

  if (!contact) return { outcome: "message_from_unknown_contact", organizationId };

  // If the guest replied to an outbound campaign message, mark it as read even if read receipts were delayed/off.
  const now = new Date();
  if (replyTo) {
    await Message.updateOne(
      { _id: replyTo._id, organizationId, status: { $in: statusesBefore("read") } },
      { $set: { status: "read", readAt: now } }
    );
    if (replyTo.campaignRecipientId) {
      await CampaignRecipient.updateOne(
        { _id: replyTo.campaignRecipientId, organizationId, status: { $in: statusesBefore("read") } },
        { $set: { status: "read", readAt: now } }
      );
    }
  }

  // WhatsApp Flow response (nfm_reply)
  if (msg.interactive?.type === "nfm_reply" && msg.interactive.nfm_reply?.response_json) {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(msg.interactive.nfm_reply.response_json) as Record<string, unknown>;
    } catch {
      return { outcome: "flow_invalid_json", organizationId };
    }
    const flowToken = typeof parsed.flow_token === "string" ? parsed.flow_token : undefined;
    const tokenCheck = flowToken ? verifyFlowToken(flowToken, now) : { valid: false as const, reason: "malformed" as const };
    if (!tokenCheck.valid || tokenCheck.payload.o !== organizationId) {
      await recordAudit(actor, {
        action: "rsvp.flow_rejected",
        resourceType: "rsvp",
        details: "Rejected WhatsApp Flow response with invalid or cross-tenant token",
        metadata: { reason: tokenCheck.valid ? "org_mismatch" : tokenCheck.reason },
      });
      return { outcome: "flow_token_invalid", organizationId };
    }

    const invitation = await EventGuest.findOne({
      _id: tokenCheck.payload.g,
      organizationId,
      eventId: tokenCheck.payload.e,
      guestId: contact._id,
    });
    const event = invitation ? await Event.findOne({ _id: invitation.eventId, organizationId }) : null;
    if (!invitation || !event || event.status === "cancelled" || invitation.rsvpStatus === "cancelled") {
      return { outcome: "flow_invitation_unavailable", organizationId };
    }
    if (contact.optedOut || contact.communicationSuppressed) {
      return { outcome: "flow_opted_out", organizationId };
    }

    // The accommodation / transportation form has one answer and no RSVP fields.
    if (parsed.stay_and_transport !== undefined) {
      const choice = STAY_CHOICES.find((c) => c === String(parsed.stay_and_transport).toLowerCase());
      if (!choice) return { outcome: "stay_form_invalid", organizationId };
      const saved = await applyStayForm(invitation, choice);
      if (saved.ask) {
        await enqueueJob({
          type: "rsvp.question",
          organizationId,
          payload: { eventGuestId: invitation.id as string },
          dedupeKey: `rsvp-question:${msg.id}`,
          maxAttempts: 3,
        });
      }
      return { outcome: saved.outcome, organizationId };
    }

    const assignedSessions = await EventSession.find({
      organizationId,
      eventId: event._id,
      status: { $ne: "cancelled" },
      ...(invitation.invitedSessionIds?.length ? { _id: { $in: invitation.invitedSessionIds } } : {}),
    }).sort({ startTime: 1 });

    const rawChoice = String(parsed.rsvp_choice ?? parsed.choice ?? parsed.status ?? "yes").toLowerCase();
    const choice: "yes" | "no" | "maybe" =
      rawChoice.includes("no") || rawChoice.includes("declin") || rawChoice.includes("can't")
        ? "no"
        : rawChoice.includes("maybe") || rawChoice.includes("not sure")
          ? "maybe"
          : "yes";

    const rawSelected = Array.isArray(parsed.selected_functions)
      ? parsed.selected_functions.map(String)
      : Array.isArray(parsed.functions)
        ? parsed.functions.map(String)
        : [];
    const selectedSet = new Set(rawSelected);

    if (choice === "yes" && selectedSet.size === 0) {
      const { token: portalToken } = await issueGuestAccessToken(invitation);
      const portalBase = (env.FRONTEND_URL ?? env.PUBLIC_BASE_URL ?? "").replace(/\/$/, "");
      const portalLink = portalBase ? `${portalBase}/guest/${portalToken}` : `/guest/${portalToken}`;
      await sendSessionToGuest({
        organizationId,
        mobile: contact.mobile,
        guestName: contact.name,
        guestId: contact._id,
        eventGuestId: invitation._id,
        eventId: event._id,
        purpose: "reply",
        text: `Hi ${invitation.name}, please select at least one function you will attend before confirming "Yes, I will come". You can reopen the form or update here: ${portalLink}`,
      });
      return { outcome: "flow_missing_functions", organizationId };
    }

    const assignedIds = new Set(assignedSessions.map((s) => s.id as string));
    for (const sid of selectedSet) {
      if (!assignedIds.has(sid)) {
        await recordAudit(actor, {
          action: "rsvp.flow_rejected",
          resourceType: "rsvp",
          resourceId: invitation.id,
          details: `Rejected unassigned function ${sid} in WhatsApp Flow submission`,
        });
        return { outcome: "flow_unassigned_function", organizationId };
      }
    }

    const adultsCount = Math.max(0, Number(parsed.adults_count ?? parsed.adultsCount ?? 1) || 0);
    const childrenCount = Math.max(0, Number(parsed.children_count ?? parsed.childrenCount ?? 0) || 0);

    try {
      const result = await saveFunctionRsvpSelection({
        organizationId,
        event,
        invitation,
        assignedSessions,
        source: "whatsapp_flow",
        changedBy: invitation.name,
        actor,
        needsAccommodation: Boolean(parsed.needs_accommodation ?? parsed.needsAccommodation),
        needsTransport: Boolean(parsed.needs_transport ?? parsed.needsTransport),
        now,
        functions: assignedSessions.map((s) => {
          const sid = s.id as string;
          const status =
            choice === "no"
              ? ("declined" as const)
              : choice === "maybe"
                ? selectedSet.size === 0 || selectedSet.has(sid)
                  ? ("maybe" as const)
                  : ("declined" as const)
                : selectedSet.has(sid)
                  ? ("attending" as const)
                  : ("declined" as const);
          return {
            sessionId: sid,
            status,
            adultsCount: status === "declined" ? 0 : adultsCount,
            childrenCount: status === "declined" ? 0 : childrenCount,
          };
        }),
      });

      await enqueueJob({
        type: "whatsapp.rsvp-reply",
        organizationId,
        // The form already asked for people, functions and stay.
        payload: { eventGuestId: invitation.id as string, status: result.overallStatus, skipQuestions: true },
        dedupeKey: `rsvp-reply:${msg.id}`,
        maxAttempts: 3,
      });
      return { outcome: `flow_rsvp_${result.overallStatus}`, organizationId };
    } catch (err) {
      return { outcome: `flow_rsvp_rejected: ${(err as Error).message}`, organizationId };
    }
  }

  const normalized = text.trim().toLowerCase();
  const parsedQuickReply = parseQuickReplyPayload(buttonPayload);
  const action = parsedQuickReply.action ?? inferRsvpAction(buttonPayload, text);
  const payloadGuestId = parsedQuickReply.eventGuestId;

  if (action === "ACTION_OPT_OUT" || (!buttonPayload && OPT_OUT_WORDS.has(normalized))) {
    await optOutContact(actor, contact, "whatsapp", "Guest replied STOP");
    return { outcome: "opted_out", organizationId };
  }
  if (!buttonPayload && OPT_IN_WORDS.has(normalized)) {
    await optInContact(actor, contact, "whatsapp");
    return { outcome: "opted_in", organizationId };
  }

  // "1-2 Pax (All events)" on the people / functions template.
  const range = tappedPaxRange(msg.button);
  if (range) {
    let saved: Awaited<ReturnType<typeof applyPaxRange>>;
    try {
      saved = await applyPaxRange({
        organizationId,
        contact,
        min: range.min,
        max: range.max,
        eventGuestId: range.eventGuestId ?? (replyTo?.eventGuestId ? String(replyTo.eventGuestId) : undefined),
      });
    } catch (err) {
      return { outcome: `rsvp_rejected: ${(err as Error).message}`, organizationId };
    }
    if (saved.eventGuestId) {
      // A first "Yes" also gets the confirmation and entry pass before the next question.
      await enqueueJob({
        type: saved.newlyAttending ? "whatsapp.rsvp-reply" : "rsvp.question",
        organizationId,
        payload: { eventGuestId: saved.eventGuestId, ...(saved.newlyAttending ? { status: "attending", continueQuestions: true } : {}) },
        dedupeKey: `rsvp-range:${msg.id}`,
        maxAttempts: 3,
      });
    }
    return { outcome: saved.outcome, organizationId };
  }

  // Answers to the questions asked after "Yes" (tapped, or typed while a question is open).
  if (!parsedQuickReply.action) {
    const answered = await applyQuestionReply({
      organizationId,
      contact,
      payload: buttonPayload,
      text,
      eventGuestId: replyTo?.eventGuestId ? String(replyTo.eventGuestId) : undefined,
    });
    if (answered) {
      if (answered.eventGuestId) {
        await enqueueJob({
          type: "rsvp.question",
          organizationId,
          payload: { eventGuestId: answered.eventGuestId },
          dedupeKey: `rsvp-question:${msg.id}`,
          maxAttempts: 3,
        });
      }
      return { outcome: answered.outcome, organizationId };
    }
  }

  if (action) {
    const candidateId = payloadGuestId ?? (replyTo?.eventGuestId ? String(replyTo.eventGuestId) : undefined);
    // The invitation must belong to the guest who actually sent the reply.
    const invitation = candidateId
      ? await EventGuest.findOne({ _id: candidateId, organizationId, guestId: contact._id, rsvpStatus: { $ne: "cancelled" } })
      : await EventGuest.findOne({ organizationId, guestId: contact._id, rsvpStatus: { $ne: "cancelled" } }).sort({ lastInvitedAt: -1, invitedAt: -1, createdAt: -1 });
    if (!invitation) return { outcome: candidateId ? "rsvp_invitation_mismatch" : "rsvp_without_invitation", organizationId };
    const status = action === "ACTION_RSVP_YES" ? "attending" : action === "ACTION_RSVP_NO" ? "declined" : "maybe";
    const upcoming = await upcomingFunctions(invitation);
    // A tap on one function's card answers for that function only.
    const cardFunction =
      upcoming.length > 1 && replyTo?.sessionId ? upcoming.find((s) => s.id === String(replyTo.sessionId)) : undefined;
    // "Yes" to the whole invitation is followed by a question about which functions.
    const targets = cardFunction ? [cardFunction] : status === "attending" ? [] : upcoming;
    const people = status === "declined" ? 0 : 1 + invitation.confirmedCompanions;
    try {
      await setRsvp(actor, invitation.id as string, {
        status,
        source: "whatsapp_quick_reply",
        functions: targets.map((s) => ({ sessionId: s.id as string, status, adultsCount: people, childrenCount: 0 })),
      });
      if (!cardFunction && status !== "attending") {
        // A later "Yes" starts the questions again.
        await EventGuest.updateOne({ _id: invitation._id, organizationId }, { $unset: { rsvpQuestion: 1 } });
      }
    } catch (err) {
      return { outcome: `rsvp_rejected: ${(err as Error).message}`, organizationId };
    }
    // Answer the tap (and send the QR pass on "Yes"). Keyed on the inbound message so a
    // redelivered webhook never replies twice.
    await enqueueJob({
      type: "whatsapp.rsvp-reply",
      organizationId,
      payload: { eventGuestId: invitation.id as string, status, ...(cardFunction ? { sessionId: cardFunction.id as string } : {}) },
      dedupeKey: `rsvp-reply:${msg.id}`,
      maxAttempts: 3,
    });
    return { outcome: `rsvp_${status}`, organizationId };
  }

  if (!buttonPayload && text.trim()) {
    const assistant = await handleGuestAssistantMessage({
      organizationId,
      contact,
      eventId: replyTo?.eventId ? String(replyTo.eventId) : undefined,
      text,
    });
    if (assistant.handled) {
      return { outcome: assistant.escalated ? "assistant_escalated" : "assistant_replied", organizationId };
    }
  }
  return { outcome: "message_recorded", organizationId };
}

/** How long a status for an unknown message id is retried before it is ignored as foreign. */
export const STATUS_RACE_WINDOW_MS = 10 * 60 * 1000;

/** whatsapp.process-webhook job. Claims the event so two runs cannot both process it. */
export async function processWebhookEvent(webhookEventId: string) {
  const event = await WebhookEvent.findOneAndUpdate(
    { _id: webhookEventId, status: { $in: ["received", "failed"] }, attempts: { $lt: 5 } },
    { $set: { status: "processing" }, $inc: { attempts: 1 } },
    { new: true }
  );
  if (!event) return { skipped: "already_processed" };
  try {
    let outcome: string;
    let organizationId: string | undefined;
    if (event.kind === "status") {
      outcome = await applyStatus(statusUpdateSchema.parse(event.payload));
    } else {
      ({ outcome, organizationId } = await applyInbound(inboundMessageSchema.parse(event.payload), event.phoneNumberId ?? undefined));
    }
    if (event.kind === "status" && outcome === "unknown_message" && Date.now() - (event.get("createdAt") as Date).getTime() < STATUS_RACE_WINDOW_MS) {
      // Meta can report "sent" before the send call returned and the message id was stored: retry shortly.
      throw new Error("Status for a message id not stored yet; will retry");
    }
    const ignored = ["unknown_message", "unknown_sender", "ignored_status"].includes(outcome);
    await WebhookEvent.updateOne(
      { _id: event._id },
      { $set: { status: ignored ? "ignored" : "processed", outcome, processedAt: new Date(), ...(organizationId ? { organizationId } : {}) } }
    );
    return { outcome };
  } catch (err) {
    await WebhookEvent.updateOne({ _id: event._id }, { $set: { status: "failed", error: (err as Error).message.slice(0, 500) } });
    throw err;
  }
}
